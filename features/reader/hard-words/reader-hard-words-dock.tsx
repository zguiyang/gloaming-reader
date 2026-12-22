'use client';

import { ListTreeIcon } from 'lucide-react';

import { t } from '@/i18n';

import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

type ReaderHardWordsDockProps = {
  count: number;
  tocOpen: boolean;
  aiDrawerOpen: boolean;
  onOpen: () => void;
};

/**
 * Always-visible, low-emphasis entry to the hard-words list — independent of auto-hiding chrome.
 */
export function ReaderHardWordsDock({ count, tocOpen, aiDrawerOpen, onOpen }: ReaderHardWordsDockProps) {
  const { locale } = useLocale();

  if (count <= 0) {
    return null;
  }

  return (
    <div
      className={cn(
        'fixed z-40 transition-[left,right,opacity] duration-300 ease-out-soft',
        'max-md:bottom-24 max-md:left-4',
        tocOpen ? 'md:left-[350px]' : 'md:left-5',
        'md:top-[42%] md:-translate-y-1/2',
        aiDrawerOpen && 'max-md:pointer-events-none max-md:opacity-0',
      )}
    >
      <button
        type="button"
        data-reader-ui
        aria-label={t(locale, 'content.reader.hardWords.openList', { count })}
        className={cn(
          'group relative flex size-11 items-center justify-center rounded-full',
          'border border-border/50 bg-card/85 text-muted-foreground shadow-md backdrop-blur-md',
          'hover:border-border hover:bg-card hover:text-brand-deep',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        )}
        onClick={onOpen}
      >
        <ListTreeIcon className="size-[1.15rem]" strokeWidth={1.5} aria-hidden />
        <span
          className={cn(
            'absolute -top-1 -right-1 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center',
            'rounded-full bg-primary px-1 text-[0.625rem] font-medium tabular-nums text-primary-foreground',
          )}
        >
          {count > 99 ? '99+' : count}
        </span>
      </button>
    </div>
  );
}
