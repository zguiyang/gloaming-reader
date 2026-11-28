'use client';

import Link from 'next/link';

import { t } from '@/i18n';

import { AI_SETTINGS_HREF } from '@/lib/ai-config-guidance';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

type AiSettingsCtaProps = {
  className?: string;
};

/** Compact link to Reading settings when an AI model is not configured. */
export function AiSettingsCta({ className }: AiSettingsCtaProps) {
  const { locale } = useLocale();
  return (
    <Link
      href={AI_SETTINGS_HREF}
      className={cn('text-xs font-medium text-primary underline-offset-2 hover:underline', className)}
    >
      {t(locale, 'content.reader.ai.openSettings')}
    </Link>
  );
}
