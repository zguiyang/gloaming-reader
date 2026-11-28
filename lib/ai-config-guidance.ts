import { t } from '@/i18n';

import { AUTH_ROUTES } from '@/constants';
import { ApiRequestError } from '@/lib/api-request';
import { getClientLocale } from '@/lib/client-locale';

export const AI_MODEL_NOT_CONFIGURED_CODE = 'api.errors.ai.modelNotConfigured';

export const AI_SETTINGS_HREF = AUTH_ROUTES.settings;

export function isModelNotConfiguredError(error: unknown): boolean {
  if (error instanceof ApiRequestError && error.code === AI_MODEL_NOT_CONFIGURED_CODE) {
    return true;
  }
  const locale = getClientLocale();
  const expected = t(locale, AI_MODEL_NOT_CONFIGURED_CODE);
  if (typeof error === 'string') {
    return error === AI_MODEL_NOT_CONFIGURED_CODE || error === expected;
  }
  if (error instanceof Error) {
    return error.message === expected || error.message === AI_MODEL_NOT_CONFIGURED_CODE;
  }
  return false;
}

export function isModelNotConfiguredMessage(message: string | null | undefined): boolean {
  if (!message?.trim()) return false;
  return isModelNotConfiguredError(message.trim());
}
