import { AI_SETTING_KEY_VALUES } from '@/shared/llm';

import { resolveInstanceDefaultModelId } from '@/server/domains/llm/config/defaults';
import { putSettingRecord } from '@/server/domains/llm/config/mutations';
import { createLogger } from '@/server/infra/logging/logger';

const bootstrapLogger = createLogger('LlmUserBootstrap');

/**
 * Seed Assist + Translate purpose bindings for a newly registered user from the
 * earliest usable provider-default model. Failures are logged and never block signup.
 */
export async function provisionDefaultLlmSettingsForUser(userId: string): Promise<void> {
  try {
    const modelId = await resolveInstanceDefaultModelId();
    if (!modelId) {
      return;
    }
    for (const key of AI_SETTING_KEY_VALUES) {
      await putSettingRecord(userId, key, { modelId });
    }
  } catch (error) {
    bootstrapLogger.warn(
      {
        userId,
        err: error instanceof Error ? error.message : String(error),
      },
      'Failed to provision default LLM settings for new user',
    );
  }
}
