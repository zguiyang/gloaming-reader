import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function UserAvatar({
  image,
  initial,
  sizeClass,
  badge,
  badgeTone = 'primary',
}: {
  image: string | null;
  initial: string;
  sizeClass: string;
  badge?: string | null;
  badgeTone?: 'primary' | 'muted';
}) {
  const avatar: ReactNode = image ? (
    // eslint-disable-next-line @next/next/no-img-element -- remote avatar URL
    <img
      src={image}
      alt=""
      className={cn(sizeClass, 'shrink-0 rounded-full bg-muted object-cover')}
      referrerPolicy="no-referrer"
    />
  ) : (
    <div
      className={cn(
        sizeClass,
        'flex shrink-0 items-center justify-center rounded-full bg-accent font-medium text-accent-foreground',
      )}
    >
      {initial}
    </div>
  );

  if (!badge) {
    return avatar;
  }

  return (
    <span className="relative inline-flex shrink-0">
      {avatar}
      <span
        className={cn(
          'absolute -top-1 -right-1.5 rounded-full px-1.5 text-[9px] leading-4 font-semibold ring-2 ring-background',
          badgeTone === 'primary' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground',
        )}
      >
        {badge}
      </span>
    </span>
  );
}
