'use client';

import { t } from '@/i18n';

import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { HardWordListEntry } from '@/features/reader/hard-words/reader-hard-words-list';
import { useLocale } from '@/lib/locale-context';
import { cn } from '@/lib/utils';

type ReaderHardWordsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly HardWordListEntry[];
  onSelectEntry: (entry: HardWordListEntry) => void;
};

export function ReaderHardWordsSheet({ open, onOpenChange, entries, onSelectEntry }: ReaderHardWordsSheetProps) {
  const { locale } = useLocale();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[min(70dvh,28rem)] rounded-t-2xl px-0 pb-6">
        <SheetHeader className="border-b border-border/40 px-4 pb-3 text-left">
          <SheetTitle>{t(locale, 'content.reader.hardWords.sheetTitle')}</SheetTitle>
        </SheetHeader>
        <ul className="overflow-y-auto px-2 pt-2" role="list">
          {entries.map((entry) => (
            <li key={entry.lemma}>
              <button
                type="button"
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left',
                  'font-reading text-sm text-foreground hover:bg-accent/60',
                )}
                onClick={() => onSelectEntry(entry)}
              >
                <span>{entry.word}</span>
                {entry.word.toLowerCase() !== entry.lemma ? (
                  <span className="ml-3 truncate text-xs text-muted-foreground">{entry.lemma}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
