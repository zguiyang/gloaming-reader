'use client';

import { MegaphoneIcon, XIcon } from 'lucide-react';
import { useSyncExternalStore } from 'react';

import { t } from '@/i18n';

import { useLocale } from '@/lib/locale-context';
import {
  dismissPublicBetaAnnouncement,
  getPublicBetaAnnouncementServerSnapshot,
  getPublicBetaAnnouncementVisible,
  PUBLIC_BETA_FEEDBACK_MAILTO,
  PUBLIC_BETA_GITHUB_ISSUES_URL,
  subscribePublicBetaAnnouncement,
} from '@/lib/public-beta-announcement';
import { cn } from '@/lib/utils';

type PublicBetaAnnouncementProps = {
  className?: string;
};

const feedbackLinkClassName =
  'whitespace-nowrap font-medium underline decoration-primary-foreground/50 underline-offset-4 transition-opacity hover:opacity-75 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/40';

/**
 * Dismissible public-beta announcement bar. Render above the site nav on
 * Landing + AppShell (not reader / admin).
 */
export function PublicBetaAnnouncement({ className }: PublicBetaAnnouncementProps) {
  const { locale } = useLocale();
  const visible = useSyncExternalStore(
    subscribePublicBetaAnnouncement,
    getPublicBetaAnnouncementVisible,
    getPublicBetaAnnouncementServerSnapshot,
  );

  if (!visible) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label={t(locale, 'announcement.publicBeta.regionLabel')}
      className={cn('relative z-30 border-b border-brand-deep/40 bg-brand-deep text-primary-foreground', className)}
    >
      <div className="container flex items-start gap-2.5 py-2.5 md:items-center md:gap-3">
        <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-foreground/15 px-2 py-0.5 text-xs font-semibold tracking-wide text-primary-foreground md:mt-0">
          <MegaphoneIcon className="size-3.5" strokeWidth={2} aria-hidden />
          {t(locale, 'announcement.publicBeta.title')}
        </span>
        <p className="min-w-0 flex-1 text-sm leading-6 text-pretty">
          {t(locale, 'announcement.publicBeta.description')}{' '}
          <a
            className={feedbackLinkClassName}
            href={PUBLIC_BETA_GITHUB_ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t(locale, 'announcement.publicBeta.issue')}
          </a>
          <span aria-hidden className="mx-1.5 opacity-50">
            ·
          </span>
          <a className={feedbackLinkClassName} href={PUBLIC_BETA_FEEDBACK_MAILTO}>
            {t(locale, 'announcement.publicBeta.email')}
          </a>
        </p>
        <button
          type="button"
          aria-label={t(locale, 'announcement.publicBeta.dismiss')}
          onClick={dismissPublicBetaAnnouncement}
          className="-mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-primary-foreground/70 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/40 md:-mr-2"
        >
          <XIcon className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
