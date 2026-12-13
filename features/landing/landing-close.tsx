'use client';

import Link from 'next/link';

import { t } from '@/i18n';

import { LandingPrimaryCta } from '@/features/landing/landing-auth';
import { LandingReveal } from '@/features/landing/landing-motion';
import { useLocale } from '@/lib/locale-context';

export function LandingCta() {
  const { locale } = useLocale();

  return (
    <section className="py-24 md:py-32" id="cta">
      <div className="mx-auto max-w-[1200px] px-6 text-center">
        <LandingReveal className="mx-auto max-w-xl">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl md:text-5xl">
            {t(locale, 'landing.invite.titleLine1')}
            <br />
            {t(locale, 'landing.invite.titleLine2')}
          </h2>
          <p className="mt-5 mb-9 text-base leading-relaxed text-muted-foreground sm:text-lg">
            {t(locale, 'landing.invite.body')}
          </p>
          <div className="flex justify-center">
            <LandingPrimaryCta size="lg" className="w-full sm:w-auto" />
          </div>
          <p className="mt-5 font-sans text-xs text-muted-foreground">{t(locale, 'landing.invite.footnote')}</p>
        </LandingReveal>
      </div>
    </section>
  );
}

const SUPPORT_EMAIL = 'zhaoguiyang18@outlook.com';

const LEGAL_LINKS = [
  { href: '/pricing', key: 'landing.footer.pricing' },
  { href: '/terms', key: 'landing.footer.terms' },
  { href: '/privacy', key: 'landing.footer.privacy' },
  { href: '/aup', key: 'landing.footer.aup' },
  { href: '/refund', key: 'landing.footer.refund' },
] as const;

export function LandingFooter({ billingEnabled = false }: { billingEnabled?: boolean }) {
  const { locale } = useLocale();
  const year = new Date().getFullYear();
  const brand = t(locale, 'common.appName');

  return (
    <footer className="border-t border-outline-variant bg-background py-10">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-4 px-6 text-sm text-muted-foreground sm:flex-row">
        <div className="flex items-center gap-2">
          <span className="font-heading text-lg font-semibold text-foreground">{brand}</span>
          <span className="text-xs text-muted-foreground">· {t(locale, 'landing.footer.tagline')}</span>
        </div>
        <div className="flex flex-col items-center gap-2 sm:items-end">
          {billingEnabled ? (
            <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-sans text-xs">
              {LEGAL_LINKS.map((link) => (
                <Link key={link.href} href={link.href} className="transition-colors hover:text-foreground">
                  {t(locale, link.key)}
                </Link>
              ))}
            </nav>
          ) : null}
          {billingEnabled ? (
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-sans text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              {SUPPORT_EMAIL}
            </a>
          ) : null}
        </div>
        <div className="font-sans text-xs text-muted-foreground">
          © {year} {brand}
        </div>
      </div>
    </footer>
  );
}
