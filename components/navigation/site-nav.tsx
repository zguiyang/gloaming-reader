'use client';

import { BookUpIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { t } from '@/i18n';

import { BrandMark } from '@/components/brand-mark';
import { AccountMenu, useNavAccount } from '@/components/navigation/account-menu';
import { DesktopNav } from '@/components/navigation/desktop-nav';
import { getNavCopy } from '@/components/navigation/nav-config';
import { ThemeModeNavButton } from '@/components/navigation/theme-mode-control';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthDialog } from '@/features/auth';
import { LibraryUploadDialog } from '@/features/library';
import { useLocale } from '@/lib/locale-context';

/**
 * Top site chrome for AppShell and standalone pages (e.g. pricing).
 * Desktop: primary links in-header. Mobile App: brand, upload, and account actions above the bottom tabs.
 */
export function SiteNav({
  showUpload = false,
  billingEnabled = false,
}: {
  showUpload?: boolean;
  billingEnabled?: boolean;
}) {
  const { locale } = useLocale();
  const navCopy = useMemo(() => getNavCopy(locale), [locale]);
  const { user, isPending, username, email, initial, image, isAdmin, signOut } = useNavAccount();
  const { openLogin } = useAuthDialog();
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur-sm">
      <nav className="container flex h-16 items-center justify-between gap-6 md:h-20" aria-label={navCopy.siteHeader}>
        <div className="flex min-w-0 items-center gap-8">
          <BrandMark
            href="/"
            name={navCopy.wordmark}
            ariaLabel={t(locale, 'nav.brandHomeAria')}
            appearance="editorial"
            size="md"
            className="shrink-0"
          />
          <div className="hidden md:block">
            {isPending ? <Skeleton className="h-6 w-80 rounded-md" /> : <DesktopNav />}
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-3">
          {isPending ? (
            <Skeleton className="size-9 rounded-full" />
          ) : user ? (
            <>
              {showUpload ? (
                <Button
                  variant="plain"
                  size={null}
                  type="button"
                  aria-label={t(locale, 'content.library.uploadBook')}
                  className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none md:h-9 md:w-auto md:gap-2 md:px-2.5"
                  onClick={() => setIsUploadOpen(true)}
                >
                  <BookUpIcon className="size-4" strokeWidth={1.7} aria-hidden />
                  <span className="hidden text-sm font-medium md:inline">
                    {t(locale, 'content.library.uploadBook')}
                  </span>
                </Button>
              ) : null}
              <ThemeModeNavButton />
              <AccountMenu
                userId={user.id}
                username={username}
                email={email}
                initial={initial}
                image={image}
                isAdmin={isAdmin}
                billingEnabled={billingEnabled}
                open={isAccountOpen}
                onOpenChange={setIsAccountOpen}
                onSignOut={signOut}
              />
            </>
          ) : (
            <Button
              variant="plain"
              size={null}
              type="button"
              className="text-base font-medium text-primary transition-opacity duration-200 ease-out-soft hover:opacity-80"
              onClick={() => openLogin()}
            >
              {navCopy.signIn}
            </Button>
          )}
        </div>
      </nav>
      {showUpload && user ? (
        <LibraryUploadDialog
          key={isUploadOpen ? 'open' : 'closed'}
          open={isUploadOpen}
          onOpenChange={setIsUploadOpen}
        />
      ) : null}
    </header>
  );
}
