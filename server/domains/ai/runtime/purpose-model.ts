import { type AiPurpose, settingKeyForPurpose } from '@/server/domains/ai/purposes';
import { resolveInstanceDefaultModelId } from '@/server/domains/llm/config/defaults';
import {
  assertModelAccessibleForActor,
  resolveScopedAppSettingValue,
  resolveUserOwnedAppSettingValue,
  runtimeActorFromUserId,
} from '@/server/domains/provider-scope';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

export async function resolveModelRowId(options: {
  modelRowId?: string;
  purpose?: AiPurpose;
  userId?: string;
  providerScope?: 'user-first' | 'user-only';
}): Promise<string> {
  const actor = runtimeActorFromUserId(options.userId);

  if (options.modelRowId) {
    await assertModelAccessibleForActor(options.modelRowId, actor);
    return options.modelRowId;
  }

  const purpose = options.purpose ?? 'assist';
  const key = settingKeyForPurpose(purpose);
  const value =
    options.providerScope === 'user-only' && options.userId
      ? await resolveUserOwnedAppSettingValue(key, options.userId)
      : await resolveScopedAppSettingValue(key, actor);
  if (value) {
    return value;
  }

  // When purpose bindings are unset, use the earliest provider-marked default.
  if (options.providerScope !== 'user-only') {
    const providerDefault = await resolveInstanceDefaultModelId();
    if (providerDefault) {
      return providerDefault;
    }
  }

  throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.AI.MODEL_NOT_CONFIGURED, {
    purpose,
  });
}
