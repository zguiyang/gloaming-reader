'use client';

import { HistoryIcon, MessageSquarePlusIcon, QuoteIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

import { type Locale, t } from '@/i18n';
import type { ConversationSummary } from '@/shared/conversations';

import { AiSettingsCta } from '@/components/ai-settings-cta';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ReaderMarkdown } from '@/features/reader/assist/reader-markdown';
import { useSuppressReaderChrome } from '@/features/reader/reader-chrome-suppression';
import type { ReaderAiMessage } from '@/features/reader/reader-model';
import { isModelNotConfiguredMessage } from '@/lib/ai-config-guidance';
import { useLocale } from '@/lib/locale-context';
import { useIsDesktop } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

type ReaderAiDrawerProps = {
  open: boolean;
  quote: string | null;
  messages: ReaderAiMessage[];
  suggestions: string[];
  conversations: ConversationSummary[];
  activeConversationId?: string;
  isHistoryLoading?: boolean;
  historyError?: unknown;
  onRetryHistory?: () => void;
  isSending?: boolean;
  error?: string | null;
  onOpenChange: (open: boolean) => void;
  onSend: (text: string) => void;
  onClearQuote?: () => void;
  onSelectConversation: (conversationId: string) => void;
  onStartNewConversation: () => void;
  onRefreshHistory?: () => void;
};

type DrawerPanel = 'thread' | 'history';

function formatConversationTime(value: string | Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function AiHistory({
  conversations,
  activeConversationId,
  loading,
  historyError,
  onRetryHistory,
  onSelectConversation,
}: {
  conversations: ConversationSummary[];
  activeConversationId?: string;
  loading?: boolean;
  historyError?: unknown;
  onRetryHistory?: () => void;
  onSelectConversation: (conversationId: string) => void;
}) {
  const { locale } = useLocale();
  const hasHistoryError = Boolean(historyError);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border/40 bg-surface-container-low/70 px-4 py-3">
        <p className="font-heading text-sm font-semibold text-foreground">
          {t(locale, 'content.reader.assist.historyTitle')}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        {loading ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            {t(locale, 'content.reader.assist.historyLoading')}
          </p>
        ) : null}

        {!loading && hasHistoryError ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <p className="font-heading text-sm text-foreground/80">{t(locale, 'content.reader.assist.historyError')}</p>
            {onRetryHistory ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 h-8 rounded-lg text-xs"
                onClick={onRetryHistory}
              >
                {t(locale, 'content.reader.assist.historyRetry')}
              </Button>
            ) : null}
          </div>
        ) : null}

        {!loading && !hasHistoryError && conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <p className="font-heading text-sm text-foreground/80">
              {t(locale, 'content.reader.assist.historyEmptyTitle')}
            </p>
          </div>
        ) : null}

        {!loading && !hasHistoryError && conversations.length > 0 ? (
          <div className="space-y-1">
            {conversations.map((conversation) => {
              const isActive = conversation.id === activeConversationId;
              return (
                <Button
                  variant="plain"
                  size={null}
                  key={conversation.id}
                  type="button"
                  aria-current={isActive ? 'true' : undefined}
                  className={cn(
                    'group relative flex w-full flex-col items-start gap-1 rounded-xl px-3.5 py-2.5 text-left transition-colors',
                    isActive
                      ? 'bg-primary/10 text-foreground font-medium before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-full before:bg-primary'
                      : 'text-foreground/85 hover:bg-surface-container-high/60 hover:text-foreground',
                  )}
                  onClick={() => onSelectConversation(conversation.id)}
                >
                  <p className="line-clamp-2 text-xs leading-relaxed">
                    {conversation.preview || t(locale, 'content.reader.assist.untitledConversation')}
                  </p>
                  <span className="text-[11px] text-muted-foreground/75">
                    {formatConversationTime(conversation.lastMessageAt, locale)}
                  </span>
                </Button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AiThread({
  quote,
  messages,
  suggestions,
  isSending,
  error,
  onSend,
  onClearQuote,
}: {
  quote: string | null;
  messages: ReaderAiMessage[];
  suggestions: string[];
  isSending?: boolean;
  error?: string | null;
  onSend: (text: string) => void;
  onClearQuote?: () => void;
}) {
  const { locale } = useLocale();
  const [draft, setDraft] = useState('');

  function submit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    onSend(trimmed);
    setDraft('');
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <p className="font-heading text-sm text-foreground/80">
              {t(locale, 'content.reader.assist.threadEmptyTitle')}
            </p>
          </div>
        ) : (
          messages.map((m, index) => {
            const isLastAssistantMessage = m.role === 'assistant' && index === messages.length - 1;
            return (
              <div
                key={m.id}
                className={cn(
                  'text-sm leading-[1.65]',
                  m.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-2xl rounded-tr-xs border border-border/40 bg-surface-container-high px-3.5 py-2.5 text-foreground shadow-2xs whitespace-pre-wrap break-words'
                    : 'mr-auto max-w-full text-foreground/95',
                )}
              >
                {m.role === 'user' ? (
                  m.content
                ) : (
                  <ReaderMarkdown content={m.content} streaming={isLastAssistantMessage && isSending} />
                )}
              </div>
            );
          })
        )}
        {suggestions.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-2">
            {suggestions.map((s) => (
              <Button
                variant="plain"
                size={null}
                key={s}
                type="button"
                className="rounded-full border border-border/60 bg-surface-container-high/40 px-3 py-1.5 text-xs text-foreground/80 transition-all hover:border-primary/40 hover:bg-surface-container-high hover:text-primary active:scale-98"
                onClick={() => submit(s)}
                disabled={isSending}
              >
                {s}
              </Button>
            ))}
          </div>
        ) : null}
        {error ? (
          <div className="space-y-1.5 rounded-xl border border-destructive/20 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <p>{error}</p>
            {isModelNotConfiguredMessage(error) ? <AiSettingsCta className="text-destructive" /> : null}
          </div>
        ) : null}
      </div>

      <form
        className="border-t border-border/40 bg-surface-container-low/50 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        {quote ? (
          <div className="relative mb-2 flex items-start gap-2 rounded-xl border border-border/50 bg-surface-container-high/80 p-2.5 transition-all duration-200 ease-out before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:bg-primary/70">
            <QuoteIcon className="mt-0.5 size-3.5 shrink-0 text-primary/70" />
            <p className="min-w-0 flex-1 font-serif text-xs italic leading-relaxed text-foreground/85 line-clamp-2">
              {quote}
            </p>
            {onClearQuote ? (
              <Button
                variant="plain"
                size={null}
                type="button"
                aria-label={t(locale, 'content.reader.assist.removeQuote')}
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-container-highest hover:text-foreground"
                onClick={onClearQuote}
              >
                <XIcon className="size-3" />
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-background/80 px-2 py-1 shadow-2xs focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15">
          <Input
            aria-label={t(locale, 'content.reader.assist.placeholderDefault')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              quote
                ? t(locale, 'content.reader.assist.placeholderWithQuote')
                : t(locale, 'content.reader.assist.placeholderDefault')
            }
            className="h-9 border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0"
            disabled={isSending}
          />
          <Button
            type="submit"
            size="sm"
            className="h-8 shrink-0 rounded-xl px-3 text-xs font-medium hover:bg-brand-deep"
            disabled={isSending || !draft.trim()}
          >
            {isSending ? t(locale, 'content.reader.assist.sending') : t(locale, 'content.reader.assist.send')}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function ReaderAiDrawer({
  open,
  quote,
  messages,
  suggestions,
  conversations,
  activeConversationId,
  isHistoryLoading,
  historyError,
  onRetryHistory,
  isSending,
  error,
  onOpenChange,
  onSend,
  onClearQuote,
  onSelectConversation,
  onStartNewConversation,
  onRefreshHistory,
}: ReaderAiDrawerProps) {
  useSuppressReaderChrome(open);
  const { locale } = useLocale();
  const isDesktop = useIsDesktop();
  const isSheetOpen = open && !isDesktop;
  const [panel, setPanel] = useState<DrawerPanel>('thread');

  function openThread() {
    setPanel('thread');
  }

  function openHistory() {
    onRefreshHistory?.();
    setPanel('history');
  }

  function selectConversation(conversationId: string) {
    onSelectConversation(conversationId);
    openThread();
  }

  function startNewConversation() {
    onStartNewConversation();
    openThread();
  }

  function closeDrawer() {
    openThread();
    onOpenChange(false);
  }

  return (
    <>
      <aside
        className={cn(
          'fixed inset-y-0 right-0 z-50 hidden w-96 flex-col border-l border-border/40 bg-surface-container-low transition-transform duration-300 ease-out-soft md:flex',
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
        )}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="flex h-14 items-center justify-between border-b border-border/40 px-4 bg-surface-container-low/90 backdrop-blur-xs">
          <div className="min-w-0">
            <p className="font-heading text-base font-semibold text-foreground">
              {t(locale, 'content.reader.assist.companionTitle')}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'size-8 rounded-lg text-muted-foreground hover:bg-surface-container-high hover:text-foreground',
                panel === 'history' && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary',
              )}
              aria-label={t(locale, 'content.reader.assist.historyAria')}
              aria-pressed={panel === 'history'}
              onClick={() => (panel === 'history' ? openThread() : openHistory())}
            >
              <HistoryIcon className="size-4" strokeWidth={1.75} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-lg text-muted-foreground hover:bg-surface-container-high hover:text-foreground"
              aria-label={t(locale, 'content.reader.assist.newConversationAria')}
              onClick={startNewConversation}
            >
              <MessageSquarePlusIcon className="size-4" strokeWidth={1.75} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-lg text-muted-foreground hover:bg-surface-container-high hover:text-foreground"
              aria-label={t(locale, 'content.reader.assist.closePanelAria')}
              onClick={closeDrawer}
            >
              <XIcon className="size-4" strokeWidth={1.75} />
            </Button>
          </div>
        </div>
        {panel === 'history' ? (
          <AiHistory
            conversations={conversations}
            activeConversationId={activeConversationId}
            loading={isHistoryLoading}
            historyError={historyError}
            onRetryHistory={onRetryHistory}
            onSelectConversation={selectConversation}
          />
        ) : (
          <AiThread
            quote={quote}
            messages={messages}
            suggestions={suggestions}
            isSending={isSending}
            error={error}
            onSend={onSend}
            onClearQuote={onClearQuote}
          />
        )}
      </aside>

      <Sheet open={isSheetOpen} onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : closeDrawer())}>
        <SheetContent
          side="bottom"
          className="flex h-[70vh] max-h-[640px] flex-col gap-0 rounded-t-3xl border-border/40 bg-surface-container-low p-0"
          showCloseButton={false}
        >
          <SheetHeader className="border-b border-border/40 px-5 pt-4 pb-3">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant" aria-hidden />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 text-left">
                <SheetTitle>{t(locale, 'content.reader.assist.companionTitle')}</SheetTitle>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    'size-8 rounded-lg text-muted-foreground hover:bg-surface-container-high hover:text-foreground',
                    panel === 'history' && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary',
                  )}
                  aria-label={t(locale, 'content.reader.assist.historyAria')}
                  aria-pressed={panel === 'history'}
                  onClick={() => (panel === 'history' ? openThread() : openHistory())}
                >
                  <HistoryIcon className="size-4" strokeWidth={1.75} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-lg text-muted-foreground hover:bg-surface-container-high hover:text-foreground"
                  aria-label={t(locale, 'content.reader.assist.newConversationAria')}
                  onClick={startNewConversation}
                >
                  <MessageSquarePlusIcon className="size-4" strokeWidth={1.75} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-lg text-muted-foreground hover:bg-surface-container-high hover:text-foreground"
                  aria-label={t(locale, 'content.reader.assist.closePanelAria')}
                  onClick={closeDrawer}
                >
                  <XIcon className="size-4" strokeWidth={1.75} />
                </Button>
              </div>
            </div>
          </SheetHeader>
          {panel === 'history' ? (
            <AiHistory
              conversations={conversations}
              activeConversationId={activeConversationId}
              loading={isHistoryLoading}
              historyError={historyError}
              onRetryHistory={onRetryHistory}
              onSelectConversation={selectConversation}
            />
          ) : (
            <AiThread
              quote={quote}
              messages={messages}
              suggestions={suggestions}
              isSending={isSending}
              error={error}
              onSend={onSend}
              onClearQuote={onClearQuote}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
