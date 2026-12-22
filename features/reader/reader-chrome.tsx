'use client';

import { ArrowLeftIcon, HeadphonesIcon, LanguagesIcon, MenuIcon, SparklesIcon, TypeIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { t } from '@/i18n';

import { Button } from '@/components/ui/button';
import { AUTH_ROUTES } from '@/constants';
import { type ReaderFontSize, readerFontSizeAriaLabel } from '@/features/reader/reader-model';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

type ReaderChromeProps = {
  visible: boolean;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onChromeInteract?: () => void;
  workTitle: string;
  partTitle: string;
  chapterLabel: string | null;
  progressRatio: number;
  fontSize: ReaderFontSize;
  aiOpen: boolean;
  tocOpen: boolean;
  isListening: boolean;
  isBilingual: boolean;
  isBilingualLoading?: boolean;
  onToggleToc: () => void;
  onToggleFontSize: () => void;
  onToggleAi: () => void;
  onToggleTts: () => void;
  onToggleBilingual: () => void;
  hardWordsCount?: number;
  onOpenHardWords?: () => void;
};

function navigateReaderBack(router: ReturnType<typeof useRouter>) {
  if (typeof window !== 'undefined' && window.history.length > 1) {
    router.back();
    return;
  }
  router.replace(AUTH_ROUTES.library);
}

export function ReaderChrome({
  visible,
  onPointerEnter,
  onPointerLeave,
  onChromeInteract,
  workTitle,
  partTitle,
  chapterLabel,
  progressRatio,
  fontSize,
  aiOpen,
  tocOpen,
  isListening,
  isBilingual,
  isBilingualLoading = false,
  onToggleToc,
  onToggleFontSize,
  onToggleAi,
  onToggleTts,
  onToggleBilingual,
  hardWordsCount = 0,
  onOpenHardWords,
}: ReaderChromeProps) {
  const router = useRouter();
  const { locale } = useLocale();
  const fill = Math.min(100, Math.max(0, Math.round(progressRatio)));

  function wrapChromeAction(action: () => void) {
    return () => {
      onChromeInteract?.();
      action();
    };
  }

  return (
    <header
      data-reader-chrome
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={cn(
        'fixed inset-x-0 top-0 border-b border-border/40 bg-background/90 backdrop-blur-md transition-all duration-300 ease-out-soft',
        visible ? 'z-[60] translate-y-0 opacity-100' : 'pointer-events-none z-40 -translate-y-2 opacity-0',
      )}
    >
      <div className="flex h-14 items-center justify-between gap-2 px-3 md:gap-3 md:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-1 md:gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={t(locale, 'content.reader.chrome.back')}
            onClick={wrapChromeAction(() => navigateReaderBack(router))}
          >
            <ArrowLeftIcon className="size-5" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            id="reader-toc-toggle"
            variant="ghost"
            size="icon"
            className={cn('size-10 shrink-0 text-muted-foreground hover:text-foreground', tocOpen && 'text-primary')}
            aria-label={t(locale, 'content.reader.chrome.toc')}
            aria-pressed={tocOpen}
            onClick={wrapChromeAction(onToggleToc)}
          >
            <MenuIcon className="size-5" strokeWidth={1.5} />
          </Button>
          <div className="min-w-0">
            <p className="hidden truncate font-heading text-sm text-foreground md:block">{workTitle}</p>
            <p className="truncate font-heading text-sm text-foreground md:hidden">{partTitle}</p>
            <p className="hidden truncate text-xs text-muted-foreground md:block">{partTitle}</p>
          </div>
        </div>

        {chapterLabel ? (
          <p className="hidden shrink-0 text-xs tabular-nums text-muted-foreground md:block">{chapterLabel}</p>
        ) : null}

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'size-10 text-muted-foreground hover:text-foreground',
              isBilingual && 'bg-accent text-brand-deep',
            )}
            aria-label={t(locale, 'content.reader.chrome.bilingual')}
            aria-pressed={isBilingual}
            disabled={isBilingualLoading}
            onClick={wrapChromeAction(onToggleBilingual)}
          >
            <LanguagesIcon className="size-5" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 text-muted-foreground hover:text-foreground"
            aria-label={readerFontSizeAriaLabel(fontSize, locale)}
            onClick={wrapChromeAction(onToggleFontSize)}
          >
            <TypeIcon className="size-5" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            id="reader-ai-toggle"
            variant="ghost"
            size="icon"
            className={cn('size-10 text-muted-foreground hover:text-foreground', aiOpen && 'bg-accent text-brand-deep')}
            aria-label={t(locale, 'content.reader.chrome.aiAssist')}
            aria-pressed={aiOpen}
            onClick={wrapChromeAction(onToggleAi)}
          >
            <SparklesIcon className="size-5" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'size-10 text-muted-foreground hover:text-foreground',
              isListening && 'bg-accent text-brand-deep',
            )}
            aria-label={t(locale, 'content.reader.chrome.listen')}
            aria-pressed={isListening}
            onClick={wrapChromeAction(onToggleTts)}
          >
            <HeadphonesIcon className="size-5" strokeWidth={1.5} />
          </Button>
        </div>
      </div>

      <div className="h-1 w-full bg-surface-container-highest/80" aria-hidden>
        <div
          className="h-full bg-primary transition-[width] duration-300 ease-out-soft"
          style={{ width: `${fill}%` }}
        />
      </div>

      {hardWordsCount > 0 && onOpenHardWords ? (
        <div className="border-t border-border/30 px-3 py-1.5 md:px-6">
          <button
            type="button"
            className="text-xs font-medium text-brand-deep hover:underline"
            onClick={wrapChromeAction(onOpenHardWords)}
          >
            {t(locale, 'content.reader.hardWords.chip', { count: hardWordsCount })}
          </button>
        </div>
      ) : null}
    </header>
  );
}
