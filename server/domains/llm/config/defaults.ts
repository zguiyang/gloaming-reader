import { and, asc, eq, isNull } from 'drizzle-orm';

import { llmModel as llmModelTable, llmProvider as llmProviderTable } from '@/server/db';
import { db } from '@/server/infra/db';

import { isUsableLlmConfiguration } from '@/server/domains/provider-scope/resolution';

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
