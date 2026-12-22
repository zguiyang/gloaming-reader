'use client';

import { CreditCard, Gauge, Settings, UserCircleIcon } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';

import { t } from '@/i18n';

import { AUTH_ADMIN_ROLE, AUTH_ROUTES } from '@/constants';
import { useAuthDialog } from '@/features/auth';
import { MoreMenuRow } from '@/features/more/more-menu-row';
import { MoreUserHeader } from '@/features/more/more-user-header';
import { pricingQueryKey, useBillingSubscriptionQuery } from '@/features/pricing/pricing-api';
import { resolveSubscriptionPlanForBadge } from '@/features/pricing/subscription-plan-display';
import { authClient, resolveAuthErrorMessage } from '@/lib/auth';
import { useSession } from '@/lib/auth/session';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

export function MorePage({ billingEnabled = false }: { billingEnabled?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { locale } = useLocale();
  const { openLogin } = useAuthDialog();
  // Only a real auth error (expired/revoked session) prompts a login; guests
  // are the normal state here and get the header's sign-in action instead.
  const session = useSession();

  useEffect(() => {
    if (!session.isPending && session.error?.status === 401) {
      openLogin();
    }
  }, [openLogin, session.error?.status, session.isPending]);

  const user = session.data?.user ?? null;
  const username = user?.username?.trim() || user?.name?.trim() || t(locale, 'nav.defaultReaderName');
  const email = user?.email?.trim() || '';
  const initial = username.slice(0, 1).toUpperCase();
  const image = user?.image?.trim() || null;

  const isAdmin = user?.role === AUTH_ADMIN_ROLE;
  const subscriptionQuery = useBillingSubscriptionQuery(billingEnabled && Boolean(user), user?.id);
  const subscriptionPlan = resolveSubscriptionPlanForBadge(subscriptionQuery.data?.plan, isAdmin);
  const planBadge = subscriptionPlan ? t(locale, `pricing.plans.${subscriptionPlan}.name`) : null;
  const planBadgeTone = subscriptionPlan === 'free' ? 'muted' : 'primary';

  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) {
      toast.error(resolveAuthErrorMessage(error, locale, 'auth.signOutFailed'));
      return;
    }
    toast.success(t(locale, 'auth.signOutSuccess'));
    queryClient.removeQueries({ queryKey: pricingQueryKey.subscriptionAll });
    router.replace('/');
    router.refresh();
  }

  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-lg flex-col gap-6',
        'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-500',
      )}
    >
      <MoreUserHeader
        username={username}
        email={email}
        initial={initial}
        image={image}
        isSignedIn={Boolean(user)}
        planBadge={planBadge}
        planBadgeTone={planBadgeTone}
        onSignOut={() => void signOut()}
        onSignIn={() => openLogin()}
      />

      <nav aria-label={t(locale, 'more.menuAria')}>
        <ul>
          <MoreMenuRow
            href={AUTH_ROUTES.settings}
            icon={<Settings className="size-5" strokeWidth={1.5} aria-hidden />}
            label={t(locale, 'nav.settings')}
          />
          <MoreMenuRow
            href={AUTH_ROUTES.account}
            icon={<UserCircleIcon className="size-5" strokeWidth={1.5} aria-hidden />}
            label={t(locale, 'more.accountSettings')}
          />
          {billingEnabled ? (
            <MoreMenuRow
              href="/pricing"
              icon={<CreditCard className="size-5" strokeWidth={1.5} aria-hidden />}
              label={t(locale, 'nav.subscription')}
            />
          ) : null}
          {billingEnabled ? (
            <MoreMenuRow
              href="/usage"
              icon={<Gauge className="size-5" strokeWidth={1.5} aria-hidden />}
              label={t(locale, 'nav.usage')}
            />
          ) : null}
        </ul>
      </nav>
    </div>
  );
}
