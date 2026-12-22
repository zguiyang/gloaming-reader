'use client';

import { useRouter } from 'next/navigation';

import { t } from '@/i18n';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AUTH_ROUTES } from '@/constants';
import { useAuthDialog } from '@/features/auth';
import { authClient } from '@/lib/auth';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

type PricingFreePlanCtaProps = {
  className?: string;
  size?: 'default' | 'lg';
};

/** Free tier on pricing: sign in, or go to the library when already signed in. */
export function PricingFreePlanCta({ className, size = 'default' }: PricingFreePlanCtaProps) {
  const { locale } = useLocale();
  const { data, isPending } = authClient.useSession();
  const user = data?.user ?? null;
  const { openLogin } = useAuthDialog();
  const router = useRouter();
  const label = user ? t(locale, 'landing.cta.goToLibrary') : t(locale, 'landing.cta.startReading');

  if (isPending) {
    return <Skeleton className={cn('rounded-xl', size === 'lg' ? 'h-14 w-44' : 'h-12 w-40', className)} />;
  }

  return (
    <Button
      type="button"
      className={cn(
        'h-auto rounded-xl bg-primary font-medium text-primary-foreground',
        'shadow-card transition-[background-color,box-shadow] duration-200 ease-out-soft',
        'hover:bg-brand-deep hover:shadow-float',
        size === 'lg' ? 'px-8 py-4 text-base' : 'inline-flex items-center gap-2 px-6 py-3.5 text-base',
        'w-full justify-center',
        className,
      )}
      onClick={() => {
        if (user) {
          router.push(AUTH_ROUTES.library);
        } else {
          openLogin();
        }
      }}
    >
      <span>{label}</span>
      <span aria-hidden className="text-primary-foreground/90">
        →
      </span>
    </Button>
  );
}
