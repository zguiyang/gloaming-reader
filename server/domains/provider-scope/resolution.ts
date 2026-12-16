import { and, asc, eq, isNull } from 'drizzle-orm';

import {
  llmAppSetting as llmAppSettingTable,
  llmModel as llmModelTable,
  llmProvider as llmProviderTable,
  ttsConfig as ttsConfigTable,
} from '@/server/db';
import {
  AI_PURPOSE_TO_SETTING_KEY,
  type AiPurposeName,
  type AiSettingKey,
  assertWireVariantForFamily,
  isLlmApiFamily,
  isRuntimeImplemented,
} from '@/shared/llm';
import { TTS_PROVIDER_AZURE } from '@/shared/tts';

import type { ProviderRuntimeActor } from '@/server/domains/provider-scope/types';
import { db } from '@/server/infra/db';
import { decryptApiKey } from '@/server/infra/llm';

export type TtsConfigRow = typeof ttsConfigTable.$inferSelect;

/**
 * Resolve a purpose binding user-first, skipping unavailable configuration before runtime starts.
 * Provider call failures happen later and are never handled here.
 */
export async function resolveScopedAppSettingValue(
  key: AiSettingKey,
  actor: ProviderRuntimeActor,
): Promise<string | null> {
  const candidates: string[] = [];
  if (actor.kind === 'authenticated') {
    const userRows = await db
      .select({ value: llmAppSettingTable.value })
      .from(llmAppSettingTable)
      .where(and(eq(llmAppSettingTable.key, key), eq(llmAppSettingTable.ownerUserId, actor.userId)))
      .limit(1);
    if (userRows[0]?.value) {
      candidates.push(userRows[0].value);
    }
  }

  const instanceRows = await db
    .select({ value: llmAppSettingTable.value })
    .from(llmAppSettingTable)
    .where(and(eq(llmAppSettingTable.key, key), isNull(llmAppSettingTable.ownerUserId)))
    .limit(1);
  if (instanceRows[0]?.value && !candidates.includes(instanceRows[0].value)) {
    candidates.push(instanceRows[0].value);
  }

  for (const modelId of candidates) {
    if (await isUsableLlmConfiguration(modelId, actor)) {
      return modelId;
    }
  }
  return null;
}

export async function isUsableLlmConfiguration(modelId: string, actor: ProviderRuntimeActor): Promise<boolean> {
  const rows = await db
    .select({
      ownerUserId: llmProviderTable.ownerUserId,
      modelEnabled: llmModelTable.isEnabled,
      wireVariant: llmModelTable.wireVariant,
      providerEnabled: llmProviderTable.isEnabled,
      apiFamily: llmProviderTable.apiFamily,
      apiKeyCiphertext: llmProviderTable.apiKeyCiphertext,
    })
    .from(llmModelTable)
    .innerJoin(llmProviderTable, eq(llmModelTable.providerId, llmProviderTable.id))
    .where(eq(llmModelTable.id, modelId))
    .limit(1);
  const row = rows[0];
  if (!row || !row.modelEnabled || !row.providerEnabled) {
    return false;
  }
  if (row.ownerUserId !== null && (actor.kind !== 'authenticated' || row.ownerUserId !== actor.userId)) {
    return false;
  }
  if (!isLlmApiFamily(row.apiFamily) || !isRuntimeImplemented(row.apiFamily)) {
    return false;
  }
  try {
    assertWireVariantForFamily(row.apiFamily, row.wireVariant);
    return Boolean(decryptApiKey(row.apiKeyCiphertext).trim());
  } catch {
    return false;
  }
}

/** Resolve only a provider owned by this user. Background P2 tagging must never charge the instance provider. */
export async function resolveUserOwnedAppSettingValue(key: AiSettingKey, userId: string): Promise<string | null> {
  const rows = await db
    .select({ value: llmAppSettingTable.value })
    .from(llmAppSettingTable)
    .where(and(eq(llmAppSettingTable.key, key), eq(llmAppSettingTable.ownerUserId, userId)))
    .limit(1);
  const modelId = rows[0]?.value;
  if (!modelId) return null;
  const usable = await db
    .select({ ownerUserId: llmProviderTable.ownerUserId })
    .from(llmModelTable)
    .innerJoin(llmProviderTable, eq(llmModelTable.providerId, llmProviderTable.id))
    .where(eq(llmModelTable.id, modelId))
    .limit(1);
  if (usable[0]?.ownerUserId !== userId) return null;
  return (await isUsableLlmConfiguration(modelId, { kind: 'authenticated', userId })) ? modelId : null;
}

/**
 * Resolve a purpose binding to instance-owned configuration only.
 * Instance-scoped jobs must never fall back to a user purpose binding.
 */
export async function resolveInstanceAppSettingValue(key: AiSettingKey): Promise<string | null> {
  const rows = await db
    .select({ value: llmAppSettingTable.value })
    .from(llmAppSettingTable)
    .where(and(eq(llmAppSettingTable.key, key), isNull(llmAppSettingTable.ownerUserId)))
    .limit(1);
  const modelId = rows[0]?.value;
  if (!modelId) return null;
  const owned = await db
    .select({ ownerUserId: llmProviderTable.ownerUserId })
    .from(llmModelTable)
    .innerJoin(llmProviderTable, eq(llmModelTable.providerId, llmProviderTable.id))
    .where(eq(llmModelTable.id, modelId))
    .limit(1);
  if (owned[0]?.ownerUserId !== null) return null;
  return (await isUsableLlmConfiguration(modelId, { kind: 'anonymous' })) ? modelId : null;
}

export type AiSpendScope = 'user' | 'instance' | 'none';

/**
 * Resolve the instance default model: earliest-created enabled instance provider
 * that has an enabled default model, and whose configuration is usable.
 */
export async function resolveInstanceDefaultModelId(): Promise<string | null> {
  const rows = await db
    .select({
      modelId: llmModelTable.id,
    })
    .from(llmModelTable)
    .innerJoin(llmProviderTable, eq(llmModelTable.providerId, llmProviderTable.id))
    .where(
      and(
        isNull(llmProviderTable.ownerUserId),
        eq(llmProviderTable.isEnabled, true),
        eq(llmModelTable.isEnabled, true),
        eq(llmModelTable.isDefault, true),
      ),
    )
    .orderBy(asc(llmProviderTable.createdAt), asc(llmModelTable.createdAt));

  for (const row of rows) {
    if (await isUsableLlmConfiguration(row.modelId, { kind: 'anonymous' })) {
      return row.modelId;
    }
  }
  return null;
}

/**
 * Who pays for a user-initiated AI call with this purpose: the user's own
 * usable binding (`user`, BYOK — no hosted quota charged), the instance
 * binding (`instance`, counts against the subscription quota), or nothing
 * usable (`none`, the request will fail with a configuration error anyway).
 *
 * When purpose bindings are unset, model resolution falls back to the
 * provider-marked instance default — that spend is still on the instance and
 * must be reported as `instance`, or quota gates silently skip it.
 */
export async function resolveAiSpendScope(userId: string, purpose: AiPurposeName): Promise<AiSpendScope> {
  const key = AI_PURPOSE_TO_SETTING_KEY[purpose];
  if (await resolveUserOwnedAppSettingValue(key, userId)) {
    return 'user';
  }
  if (await resolveInstanceAppSettingValue(key)) {
    return 'instance';
  }
  if (await resolveInstanceDefaultModelId()) {
    return 'instance';
  }
  return 'none';
}

/**
 * TTS credentials for synthesis. Always the instance row — users only pick voices
 * (overlaid in reader-audio); they no longer bring their own TTS keys.
 */
export async function resolveScopedTtsConfigRow(_actor: ProviderRuntimeActor): Promise<TtsConfigRow | null> {
  return resolveInstanceTtsConfigRow();
}

/** Resolve only the Instance TTS configuration, independent of any authenticated actor. */
export async function resolveInstanceTtsConfigRow(): Promise<TtsConfigRow | null> {
  const instanceRows = await db.select().from(ttsConfigTable).where(isNull(ttsConfigTable.ownerUserId)).limit(1);
  return selectUsableTtsConfig(null, instanceRows[0] ?? null);
}

export function selectUsableTtsConfig(
  userRow: TtsConfigRow | null,
  instanceRow: TtsConfigRow | null,
): TtsConfigRow | null {
  if (userRow && isUsableTtsConfiguration(userRow)) {
    return userRow;
  }
  return instanceRow && isUsableTtsConfiguration(instanceRow) ? instanceRow : null;
}

function isUsableTtsConfiguration(row: TtsConfigRow): boolean {
  if (!row.isEnabled || row.provider !== TTS_PROVIDER_AZURE || !row.region.trim()) {
    return false;
  }
  try {
    return Boolean(decryptApiKey(row.apiKeyCiphertext).trim());
  } catch {
    return false;
  }
}

export async function loadInstanceTtsConfigRow(): Promise<TtsConfigRow | null> {
  const rows = await db.select().from(ttsConfigTable).where(isNull(ttsConfigTable.ownerUserId)).limit(1);
  return rows[0] ?? null;
}
