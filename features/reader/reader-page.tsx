'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';

import { t } from '@/i18n';

import { useAuthDialog } from '@/features/auth';
import { bookDetailQueryKey } from '@/features/book-detail/book-detail-query-key';
import { buildInlineGlossSpecs, type InlineGlossQuerySnapshot, inlineGlossKey } from '@/features/content/inline-gloss';
import { libraryQueryKey } from '@/features/library/library-api';
import { ReaderAiDrawer } from '@/features/reader/assist/reader-ai-drawer';
import { ReaderAiInline } from '@/features/reader/assist/reader-ai-inline';
import { useReaderAssist } from '@/features/reader/assist/use-reader-assist';
import { useReaderListenHighlight } from '@/features/reader/audio/reader-audio-highlight';
import { ReaderTts } from '@/features/reader/audio/reader-tts';
import { useReaderAudio } from '@/features/reader/audio/use-reader-audio';
import {
  dictionaryLookupQueryOptions,
  useDictionaryLookupQuery,
} from '@/features/reader/dictionary/reader-dictionary-api';
import { dedupeHardWordsByLemma } from '@/features/reader/hard-words/reader-hard-words-list';
import { scrollToHardWordItem } from '@/features/reader/hard-words/reader-hard-words-highlight';
import { ReaderHardWordsDock } from '@/features/reader/hard-words/reader-hard-words-dock';
import { ReaderHardWordsSheet } from '@/features/reader/hard-words/reader-hard-words-sheet';
import { useReaderHardWords } from '@/features/reader/hard-words/use-reader-hard-words';
import { ReaderDictionaryView } from '@/features/reader/dictionary/reader-dictionary-view';
import {
  formatReaderApiError,
  getReaderBootstrapCommand,
  resolvePartId,
  toReaderViewModel,
  useReaderPartQuery,
  useReaderPartsQuery,
  useReaderStateMutation,
  useReadingStateQuery,
} from '@/features/reader/reader-api';
import { ReaderChapterNav } from '@/features/reader/reader-chapter-nav';
import { ReaderChrome } from '@/features/reader/reader-chrome';
import { ReaderChromeHint } from '@/features/reader/reader-chrome-hint';
import {
  ReaderChromeSuppressionProvider,
  useReaderChromeSuppressed,
} from '@/features/reader/reader-chrome-suppression';
import { useReaderChromeVisibility } from '@/features/reader/use-reader-chrome-visibility';
import {
  getReaderChromeHintEligible,
  getReaderChromeHintServerSnapshot,
  markReaderChromeHintSeen,
  subscribeReaderChromeHint,
} from '@/features/reader/reader-chrome-hint-state';
import { useReadingHeartbeat } from '@/features/reader/reader-heartbeat';
import type {
  ReaderAnchorRestore,
  ReaderFontSize,
  ReaderPlaybackRate,
  ReaderSelection,
  ReaderSelectionRect,
  ReaderTextAnchor,
  ReaderViewModel,
} from '@/features/reader/reader-model';
import {
  adjacentPart,
  DEFAULT_READER_PLAYBACK_RATE,
  formatDictionaryWordDeepDivePrompt,
  isAnchorRestorePending,
  isReaderScrollIntentKey,
  nextPlaybackRate,
  partIndex,
  planAnchorRestoreApply,
  READER_ANCHOR_RESTORE_SETTLE_MS,
  READER_ANCHOR_THROTTLE_MS,
  releaseAnchorRestoreMarkers,
  resolveAnchorFlushRatio,
  resolveAnchorRatio,
  resolveReaderInternalLink,
  scrollPositionRatio,
  shouldPersistAnchor,
  startAnchorRestore,
} from '@/features/reader/reader-model';
import { ReaderPart, ReaderPartSkeleton } from '@/features/reader/reader-part';
import { ReaderSelectionToolbar } from '@/features/reader/reader-selection-toolbar';
import { ReaderTocSidebar } from '@/features/reader/reader-toc-sidebar';
import { ReaderUnavailable } from '@/features/reader/reader-unavailable';
import { useReaderTranslate } from '@/features/reader/translate/use-reader-translate';
import type { ReaderWordTapPayload } from '@/features/reader/use-reader-text-selection';
import { isReadingStateRevisionConflict, saveReadingAnchor } from '@/features/reading-state/reading-state-api';
import { coverUrlFromAssetId } from '@/lib/asset-url';
import { authClient } from '@/lib/auth';
import { useLocale } from '@/lib/locale-context';

type ReaderPageProps = {
  workId: string;
};

const FONT_CYCLE: ReaderFontSize[] = ['sm', 'md', 'lg'];
const READER_CHROME_HINT_TIMEOUT_MS = 10_000;

type ReaderInlineGloss = {
  key: string;
  word: string;
  contextSentence?: string;
  anchor: ReaderTextAnchor;
};

type ReaderDictionaryCardState = {
  word: string;
  contextSentence?: string;
  rect?: ReaderSelectionRect;
  top: number;
  left: number;
};

const NO_INLINE_GLOSSES: ReaderInlineGloss[] = [];

/** Keydown targets that own scroll/activation keys instead of the reading column. */
function isInteractiveScrollTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return (
    target.closest(
      'button, a[href], input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="button"]',
    ) !== null
  );
}

function rectOf(rect: DOMRect): ReaderSelectionRect {
  return {
    top: rect.top,
    left: rect.left,
    bottom: rect.bottom,
    right: rect.right,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * Reader side panels close by becoming `inert`, which drops focus to <body> when the
 * close control lived inside the panel. Return focus to a sensible anchor only when
 * focus was actually lost, so closing from the chrome toggle does not steal it.
 */
function focusAfterPanelClose(getTarget: () => HTMLElement | null) {
  window.requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    getTarget()?.focus({ preventScroll: true });
  });
}

export function ReaderPage(props: ReaderPageProps) {
  return (
    <ReaderChromeSuppressionProvider>
      <ReaderPageContent {...props} />
    </ReaderChromeSuppressionProvider>
  );
}

function ReaderPageContent({ workId }: ReaderPageProps) {
  const { locale } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const preferredPartId = searchParams.get('part')?.trim() || null;
  const queryClient = useQueryClient();
  const { openLogin } = useAuthDialog();
  const { data: authData } = authClient.useSession();
  const isAuthenticated = Boolean(authData?.user);

  const partsQuery = useReaderPartsQuery(workId);
  const stateQuery = useReadingStateQuery(workId);
  const { refetch: refetchState } = stateQuery;
  // `useMutation()` returns a fresh wrapper object on every render; the bound
  // mutateAsync is stable, so effects and callbacks depend on that instead.
  const { mutateAsync: mutateReadingState } = useReaderStateMutation(workId);

  const [activePartId, setActivePartId] = useState<string | null>(null);
  const partQuery = useReaderPartQuery(activePartId);
  const [localProgressRatio, setLocalProgressRatio] = useState<number | null>(null);
  const bootstrapStartedRef = useRef(false);

  useReadingHeartbeat(isAuthenticated && Boolean(activePartId));

  const chromeHintEligible = useSyncExternalStore(
    subscribeReaderChromeHint,
    getReaderChromeHintEligible,
    getReaderChromeHintServerSnapshot,
  );
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [hardWordsSheetOpen, setHardWordsSheetOpen] = useState(false);
  const [fontSize, setFontSize] = useState<ReaderFontSize>('md');
  const [selection, setSelection] = useState<ReaderSelection | null>(null);
  // Inline glosses accumulate for the current chapter visit and stay put once
  // shown — closing the card never hides them; only leaving the chapter or a
  // reload drops them. The card is their transient second hop.
  const chapterVisitKey = `${workId}:${activePartId ?? ''}`;
  const [glossesState, setGlossesState] = useState<{ visitKey: string; items: ReaderInlineGloss[] }>({
    visitKey: '',
    items: NO_INLINE_GLOSSES,
  });
  const glosses = glossesState.visitKey === chapterVisitKey ? glossesState.items : NO_INLINE_GLOSSES;
  const [dictionaryCardState, setDictionaryCardState] = useState<{
    visitKey: string;
    card: ReaderDictionaryCardState;
  } | null>(null);
  const dictionaryCard =
    dictionaryCardState && dictionaryCardState.visitKey === chapterVisitKey ? dictionaryCardState.card : null;

  function setGlosses(updater: (prev: ReaderInlineGloss[]) => ReaderInlineGloss[]) {
    setGlossesState((prev) => ({
      visitKey: chapterVisitKey,
      items: updater(prev.visitKey === chapterVisitKey ? prev.items : NO_INLINE_GLOSSES),
    }));
  }

  function setDictionaryCard(card: ReaderDictionaryCardState | null) {
    setDictionaryCardState(card ? { visitKey: chapterVisitKey, card } : null);
  }

  // Read by the article click handler in the same event that closes the card,
  // so it must reflect the rendered state without waiting for a re-render.
  const cardOpenRef = useRef(false);
  useEffect(() => {
    cardOpenRef.current = Boolean(dictionaryCard);
  }, [dictionaryCard]);

  // Leaving a chapter drops its glosses and card for good: the stored items
  // keep their old visit key, so coming back to that chapter must not bring
  // them back.
  const [renderedVisitKey, setRenderedVisitKey] = useState(chapterVisitKey);
  if (renderedVisitKey !== chapterVisitKey) {
    setRenderedVisitKey(chapterVisitKey);
    setGlossesState({ visitKey: chapterVisitKey, items: NO_INLINE_GLOSSES });
    setDictionaryCardState(null);
  }
  const [playbackRate, setPlaybackRate] = useState<ReaderPlaybackRate>(DEFAULT_READER_PLAYBACK_RATE);
  const [listeningSentenceIndex, setListeningSentenceIndex] = useState<number | null>(null);
  const [selectedSentenceIndex, setSelectedSentenceIndex] = useState<number | null>(null);
  const [tappedSentenceIndex, setTappedSentenceIndex] = useState<number | null>(null);

  const contentRef = useRef<HTMLDivElement | null>(null);
  const restoredPartRef = useRef<string | null>(null);
  const anchorRestoreRef = useRef<ReaderAnchorRestore | null>(null);
  const anchorSaveRef = useRef<{
    lastSavedRatio: number | null;
    lastSavedAt: number;
    pendingRatio: number | null;
    lastFlushedRatio: number | null;
    timer: ReturnType<typeof setTimeout> | null;
  }>({
    lastSavedRatio: null,
    lastSavedAt: 0,
    pendingRatio: null,
    lastFlushedRatio: null,
    timer: null,
  });
  const activePartIdRef = useRef<string | null>(null);
  const pendingFragmentRef = useRef<string | null>(null);
  // Chapter navigation / finish issue a reading-state mutation that carries the
  // revision read at call time. A second click while one is in flight would
  // reuse the same revision and 409, so only one state action may run at once.
  const stateActionInFlightRef = useRef(false);

  const partsData = partsQuery.data;
  const stateData = stateQuery.data ?? null;
  const savedAnchor = stateData?.anchor ?? null;
  const loadedPartId = partQuery.data?.part.id ?? null;

  // Read the latest anchor inside the restore effect without re-running it (and
  // tearing down an in-flight restore) when the anchor object identity changes.
  const savedAnchorRef = useRef(savedAnchor);
  useEffect(() => {
    savedAnchorRef.current = savedAnchor;
  }, [savedAnchor]);

  const assist = useReaderAssist({
    workId,
    partId: activePartId,
    isAuthenticated,
    openLogin,
  });

  const isAiDrawerOpen = assist.aiMode === 'drawer';
  const isInlineOpen = assist.aiMode === 'inline' && Boolean(assist.inlineSession);
  const chromeSuppressed = useReaderChromeSuppressed();
  const readerChrome = useReaderChromeVisibility();

  const translate = useReaderTranslate({
    partId: activePartId,
    isAuthenticated,
    openLogin,
  });

  // Stable identity: an inline literal here re-ran the sanitize + DOM transform
  // memo inside ReadingPartView on every reader render (scroll, selection, audio).
  const bilingualData = useMemo(
    () =>
      translate.isActive
        ? {
            sentences: translate.sentences,
            translationsByIndex: translate.translationsByIndex,
            titleZh: translate.titleZh,
            isLoading: translate.isLoading,
            isStreaming: translate.isStreaming,
            error: translate.error,
          }
        : null,
    [
      translate.isActive,
      translate.sentences,
      translate.translationsByIndex,
      translate.titleZh,
      translate.isLoading,
      translate.isStreaming,
      translate.error,
    ],
  );

  const glossQueries = useMemo(
    () =>
      glosses.map((gloss) =>
        dictionaryLookupQueryOptions({
          word: gloss.word,
          contextSentence: gloss.contextSentence,
          workId,
          partId: activePartId ?? undefined,
        }),
      ),
    [glosses, workId, activePartId],
  );
  const combineInlineGlosses = useCallback(
    (results: readonly InlineGlossQuerySnapshot[]) => buildInlineGlossSpecs(glosses, results),
    [glosses],
  );
  const inlineGlosses = useQueries({
    queries: glossQueries,
    combine: combineInlineGlosses,
  });

  const dictionaryQuery = useDictionaryLookupQuery({
    word: dictionaryCard?.word ?? null,
    contextSentence: dictionaryCard?.contextSentence,
    workId,
    partId: activePartId ?? undefined,
    enabled: Boolean(dictionaryCard?.word),
  });

  const reader: ReaderViewModel | null =
    partsData && partQuery.data ? toReaderViewModel(partsData, partQuery.data, stateQuery.data ?? null) : null;

  const readerAudio = useReaderAudio({
    contentRef,
    partId: reader?.partId ?? null,
    ttsConfigured: reader?.ttsConfigured ?? false,
  });
  const stopAudio = readerAudio.stop;

  const hardWordsQuery = useReaderHardWords({
    contentRef,
    partId: reader?.partId ?? null,
    contentVersion: reader?.html ?? null,
    enabled: isAuthenticated && Boolean(reader?.html),
  });

  const hardWordEntries = useMemo(
    () => dedupeHardWordsByLemma(hardWordsQuery.data?.items ?? []),
    [hardWordsQuery.data?.items],
  );

  useReaderListenHighlight({
    contentRef,
    partId: reader?.partId ?? null,
    html: reader?.html ?? null,
    segment: readerAudio.state.segment,
    audioStatus: readerAudio.state.status,
    selectionActive: Boolean(selection),
    audioRef: readerAudio.audioRef,
    onActiveSentenceChange: setListeningSentenceIndex,
  });

  useEffect(() => {
    if (!partsData || bootstrapStartedRef.current) return;
    if (isAuthenticated) {
      // Wait for a settled reading-state result. Real fetch/schema/auth errors
      // must not be treated as "no state" and must not trigger first-open.
      if (stateQuery.isPending) return;
      if (stateQuery.isError) return;
    }

    bootstrapStartedRef.current = true;
    const partId = resolvePartId(partsData.parts, stateData, preferredPartId);

    void (async () => {
      if (!isAuthenticated) {
        setActivePartId(partId);
        return;
      }
      try {
        const opened = await mutateReadingState(
          getReaderBootstrapCommand({
            stateStatus: stateData?.status ?? null,
            resolvedPartId: partId,
            preferredPartId,
          }),
        );
        setLocalProgressRatio(opened.progressRatio);
        setActivePartId(opened.currentPartId ?? partId);
      } catch (error) {
        if (isReadingStateRevisionConflict(error)) {
          const refreshed = await refetchState();
          const recovered = refreshed.data;
          setLocalProgressRatio(recovered?.progressRatio ?? null);
          setActivePartId(recovered?.currentPartId ?? partId);
          return;
        }
        toast.error(formatReaderApiError(error));
        setActivePartId(partId);
      }
    })();
  }, [
    partsData,
    stateData,
    stateQuery.isPending,
    stateQuery.isError,
    isAuthenticated,
    preferredPartId,
    refetchState,
    mutateReadingState,
  ]);

  const persistAnchor = useCallback(
    (ratio: number) => {
      if (!isAuthenticated || !activePartId) return;
      void saveReadingAnchor(workId, { partId: activePartId, ratio }).catch(() => {
        // Background position save — never surface failure to the reader.
      });
    },
    [activePartId, isAuthenticated, workId],
  );
  const persistAnchorRef = useRef(persistAnchor);
  useEffect(() => {
    persistAnchorRef.current = persistAnchor;
  }, [persistAnchor]);

  // A saved position belongs to exactly one part; reset throttle state and any
  // in-flight restore when the open chapter changes.
  useEffect(() => {
    activePartIdRef.current = activePartId;
    anchorRestoreRef.current = null;
    restoredPartRef.current = null;
    const saveState = anchorSaveRef.current;
    saveState.lastSavedRatio = null;
    saveState.pendingRatio = null;
    saveState.lastFlushedRatio = null;
    if (saveState.timer != null) {
      clearTimeout(saveState.timer);
      saveState.timer = null;
    }
  }, [activePartId]);

  // Restore the saved within-chapter position. A resolved part query only means
  // the content node exists; images, webfonts, and translation inserts keep
  // changing its height afterwards. The restore therefore owns the scroll
  // position for a bounded settle window, re-applying the ratio whenever the
  // scrollable range changes, and yields immediately to reader scroll intent.
  useEffect(() => {
    if (!activePartId || loadedPartId !== activePartId) return;
    if (restoredPartRef.current === activePartId) return;

    const contentEl = contentRef.current;
    if (!contentEl) return;
    const container: HTMLDivElement = contentEl;

    const ratio = resolveAnchorRatio(savedAnchorRef.current, activePartId);
    restoredPartRef.current = activePartId;

    // No saved (or top) anchor: a new part starts at the top.
    if (ratio == null || ratio <= 0) {
      container.scrollTop = 0;
      return;
    }

    const partId = activePartId;
    const started = startAnchorRestore({ partId, ratio });
    if (!started) return;

    anchorRestoreRef.current = started;
    const saveState = anchorSaveRef.current;
    saveState.lastSavedRatio = ratio;

    let current = started;
    let isTornDown = false;
    let isFontsCancelled = false;

    function teardown() {
      if (isTornDown) return;
      isTornDown = true;
      isFontsCancelled = true;
      observer?.disconnect();
      container.removeEventListener('load', onContentLoad, true);
      container.removeEventListener('wheel', onUserIntent);
      container.removeEventListener('touchmove', onUserIntent);
      container.removeEventListener('keydown', onKeyIntent);
      clearTimeout(settleTimer);
    }

    function runApply(hasUserScrolled: boolean) {
      // Ignore queued work once this part is no longer the open chapter.
      if (activePartIdRef.current !== partId) return;
      const plan = planAnchorRestoreApply({
        restore: current,
        now: Date.now(),
        hasUserScrolled,
        metrics: { scrollHeight: container.scrollHeight, clientHeight: container.clientHeight },
      });
      current = plan.restore;
      anchorRestoreRef.current = current;
      if (plan.applyTop != null) {
        container.scrollTop = plan.applyTop;
      }
      if (current.status !== 'restoring') teardown();
    }

    function onContentLoad() {
      runApply(false);
    }

    function onUserIntent() {
      runApply(true);
    }

    // Only actual scroll keys cancel; a click, selection, typing key, or a key
    // owned by a focused control (e.g. Space activating a button) does not.
    function onKeyIntent(event: KeyboardEvent) {
      if (
        isReaderScrollIntentKey({
          key: event.key,
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
          isInteractiveTarget: isInteractiveScrollTarget(event.target),
        })
      ) {
        runApply(true);
      }
    }

    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => runApply(false));
    if (observer) {
      const content = container.firstElementChild;
      if (content) observer.observe(content);
      observer.observe(container);
    }

    container.addEventListener('load', onContentLoad, true);
    container.addEventListener('wheel', onUserIntent, { passive: true });
    container.addEventListener('touchmove', onUserIntent, { passive: true });
    container.addEventListener('keydown', onKeyIntent);

    const settleTimer = setTimeout(() => runApply(false), READER_ANCHOR_RESTORE_SETTLE_MS + 50);
    runApply(false);

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!isFontsCancelled) runApply(false);
      });
    }

    return () => {
      teardown();
      // Strict Mode replays setup → cleanup → setup. Releasing an in-flight
      // restore lets the replayed setup re-attach stabilization; a settled or
      // cancelled restore keeps its marker so a later dependency change cannot
      // re-apply the anchor over the reader's position.
      const released = releaseAnchorRestoreMarkers({
        partId,
        restoredPartId: restoredPartRef.current,
        restore: anchorRestoreRef.current,
      });
      restoredPartRef.current = released.restoredPartId;
      anchorRestoreRef.current = released.restore;
    };
  }, [activePartId, loadedPartId, stateQuery.isSuccess]);

  const scheduleAnchorSave = useCallback((ratio: number) => {
    const saveState = anchorSaveRef.current;
    const now = Date.now();
    // A restore is still writing scrollTop; those scroll events are not reader intent.
    if (isAnchorRestorePending(anchorRestoreRef.current, now)) return;
    if (
      !shouldPersistAnchor({ lastSavedRatio: saveState.lastSavedRatio, lastSavedAt: saveState.lastSavedAt, now, ratio })
    ) {
      saveState.pendingRatio = ratio;
      if (saveState.timer == null) {
        const delay = Math.max(0, READER_ANCHOR_THROTTLE_MS - (now - saveState.lastSavedAt));
        saveState.timer = setTimeout(() => {
          saveState.timer = null;
          const pending = saveState.pendingRatio;
          if (pending == null) return;
          const at = Date.now();
          if (
            !shouldPersistAnchor({
              lastSavedRatio: saveState.lastSavedRatio,
              lastSavedAt: saveState.lastSavedAt,
              now: at,
              ratio: pending,
            })
          ) {
            return;
          }
          saveState.lastSavedRatio = pending;
          saveState.lastSavedAt = at;
          saveState.pendingRatio = null;
          persistAnchorRef.current(pending);
        }, delay);
      }
      return;
    }
    saveState.lastSavedRatio = ratio;
    saveState.lastSavedAt = now;
    saveState.pendingRatio = null;
    persistAnchorRef.current(ratio);
  }, []);

  // Single ref-driven flush for lifecycle writes. It captures the live scroll
  // ratio (falling back to a scheduled one) and always re-sends with keepalive,
  // so a position whose last request was an immediate non-keepalive save that
  // unload aborts is not lost. Deduped so visibility + pagehide + unmount do
  // not repeat the same write. Returns when the request settles so chapter
  // navigation can await the old chapter before switching parts.
  const flushAnchorSave = useCallback(async (): Promise<void> => {
    const partId = activePartIdRef.current;
    if (!partId) return;
    const saveState = anchorSaveRef.current;
    if (saveState.timer != null) {
      clearTimeout(saveState.timer);
      saveState.timer = null;
    }
    const pending = saveState.pendingRatio;
    saveState.pendingRatio = null;
    // Nothing was ever observed or restored for this part; do not write a no-op anchor.
    if (saveState.lastSavedRatio == null && pending == null) return;
    const container = contentRef.current;
    const isRestorePending = isAnchorRestorePending(anchorRestoreRef.current, Date.now());
    const ratio = resolveAnchorFlushRatio({
      containerRatio: container ? scrollPositionRatio(container) : null,
      pendingRatio: pending,
      lastFlushedRatio: saveState.lastFlushedRatio,
      isRestorePending,
    });
    if (ratio == null) return;
    saveState.lastFlushedRatio = ratio;
    saveState.lastSavedRatio = ratio;
    saveState.lastSavedAt = Date.now();
    await saveReadingAnchor(workId, { partId, ratio }, { keepalive: true }).catch(() => {});
  }, [workId]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const flush = () => {
      void flushAnchorSave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flushAnchorSave, isAuthenticated]);

  // Browser history navigation (back/forward) changes ?part= without going
  // through navigateToPart. After the first-screen bootstrap, follow the URL:
  // switch the open chapter and sync reading state, mirroring chapter
  // navigation. Guards keep bootstrap in ownership of the first screen
  // (activePartId still null) and prevent loops when navigateToPart already
  // setActivePartId before pushing the new URL (preferredPartId === active).
  useEffect(() => {
    if (!bootstrapStartedRef.current) return;
    const currentPartId = activePartIdRef.current;
    if (!currentPartId || !preferredPartId || preferredPartId === currentPartId) return;
    if (!partsData?.parts.some((part) => part.id === preferredPartId)) return;
    void flushAnchorSave();
    stopAudio();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- subscribing to an external system (the URL): history navigation must adopt the ?part= value as the open chapter.
    setActivePartId(preferredPartId);
    if (!isAuthenticated) return;
    void mutateReadingState({ action: 'navigate', partId: preferredPartId })
      .then((updated) => {
        // Ignore a stale response if the reader moved on in the meantime.
        if (activePartIdRef.current === preferredPartId) {
          setLocalProgressRatio(updated.progressRatio);
        }
      })
      .catch(() => {
        // History navigation must not surface errors; the chapter already
        // switched locally.
      });
  }, [preferredPartId, partsData, isAuthenticated, flushAnchorSave, stopAudio, mutateReadingState]);

  const navigateToPart = useCallback(
    async (partId: string, mode: 'navigate' | 'complete_chapter', nextPartId?: string, fragment?: string | null) => {
      if (stateActionInFlightRef.current) return;
      if (!isAuthenticated) {
        openLogin({ reason: 'sync' });
        return;
      }
      stateActionInFlightRef.current = true;
      const partUrl = (targetPartId: string) =>
        `/read/${workId}?part=${encodeURIComponent(targetPartId)}${fragment ? `#${encodeURIComponent(fragment)}` : ''}`;
      try {
        await flushAnchorSave();
        const updated =
          mode === 'navigate'
            ? await mutateReadingState({ action: 'navigate', partId })
            : await mutateReadingState({ action: 'complete_chapter', nextPartId });
        setLocalProgressRatio(updated.progressRatio);
        stopAudio();
        setActivePartId(updated.currentPartId ?? partId);
        // push (not replace): chapter navigation must create history entries so
        // browser back/forward walks through chapters.
        router.push(partUrl(updated.currentPartId ?? partId), { scroll: false });
      } catch (error) {
        if (isReadingStateRevisionConflict(error)) {
          const refreshed = await refetchState();
          const recovered = refreshed.data;
          if (recovered) {
            setLocalProgressRatio(recovered.progressRatio);
            stopAudio();
            const recoveredPartId = recovered.currentPartId ?? partId;
            setActivePartId(recoveredPartId);
            router.push(partUrl(recoveredPartId), { scroll: false });
          }
          toast.info(t(locale, 'content.reader.toast.stateRefreshed'));
          return;
        }
        toast.error(formatReaderApiError(error));
      } finally {
        stateActionInFlightRef.current = false;
      }
    },
    [flushAnchorSave, isAuthenticated, locale, openLogin, refetchState, router, mutateReadingState, stopAudio, workId],
  );

  function clearSelectionState() {
    setSelection(null);
    setSelectedSentenceIndex(null);
    window.getSelection()?.removeAllRanges();
  }

  function clearSelectionUi() {
    clearSelectionState();
    setDictionaryCard(null);
  }

  function openGlossCard(gloss: ReaderInlineGloss, rect: ReaderSelectionRect) {
    clearSelectionState();
    setDictionaryCard({
      word: gloss.word,
      contextSentence: gloss.contextSentence,
      rect,
      top: rect.bottom + 8,
      left: Math.min(Math.max(16, rect.left + rect.width / 2), window.innerWidth - 16),
    });
    assist.closeAiSurface();
  }

  function handleInlineGlossClick(key: string, element: HTMLElement) {
    const gloss = glosses.find((item) => item.key === key);
    if (!gloss) return;
    openGlossCard(gloss, rectOf(element.getBoundingClientRect()));
  }

  /** First hop adds the gloss; tapping a word that already has one opens its card. */
  function handleTapWord(payload: ReaderWordTapPayload) {
    const key = inlineGlossKey(payload.anchor);
    const existing = glosses.find((gloss) => gloss.key === key);
    if (existing) {
      const glossEl = contentRef.current?.querySelector<HTMLElement>(`[data-inline-gloss-key="${key}"]`);
      openGlossCard(existing, glossEl ? rectOf(glossEl.getBoundingClientRect()) : payload.rect);
      return;
    }
    setGlosses((prev) => [
      ...prev,
      { key, word: payload.word, contextSentence: payload.contextSentence, anchor: payload.anchor },
    ]);
    setDictionaryCard(null);
    clearSelectionState();
  }

  /** Hard-word markup skips the inline-gloss hop and opens the dictionary card. */
  function handleTapHardWord(payload: ReaderWordTapPayload) {
    clearSelectionState();
    setDictionaryCard({
      word: payload.word,
      contextSentence: payload.contextSentence,
      rect: payload.rect,
      top: payload.rect.bottom + 8,
      left: Math.min(Math.max(16, payload.rect.left + payload.rect.width / 2), window.innerWidth - 16),
    });
    assist.closeAiSurface();
  }

  /** Blank tap closes the card only — glosses stay until the chapter is left. */
  function handleDismissCard() {
    setDictionaryCard(null);
  }

  const scrollToFragment = useCallback((fragment: string | null) => {
    if (!fragment) return;
    const root = contentRef.current;
    if (!root) return;
    const scope = root.querySelector('article') ?? root;
    const target = Array.from(scope.querySelectorAll<HTMLElement>('[id]')).find((element) => element.id === fragment);
    target?.scrollIntoView({ block: 'start' });
  }, []);

  const handleContentLink = useCallback(
    (href: string) => {
      const target = resolveReaderInternalLink(partsData?.parts ?? [], activePartId ?? '', href);
      if (!target) {
        toast.info(t(locale, 'content.reader.link.unavailable'));
        return;
      }
      if (target.partId === activePartId) {
        scrollToFragment(target.fragment);
        return;
      }
      pendingFragmentRef.current = target.fragment;
      if (isAuthenticated) {
        void navigateToPart(target.partId, 'navigate', undefined, target.fragment);
        return;
      }
      setActivePartId(target.partId);
      router.push(
        `/read/${workId}?part=${encodeURIComponent(target.partId)}${
          target.fragment ? `#${encodeURIComponent(target.fragment)}` : ''
        }`,
        { scroll: false },
      );
    },
    [activePartId, isAuthenticated, locale, navigateToPart, partsData?.parts, router, scrollToFragment, workId],
  );

  useEffect(() => {
    if (!pendingFragmentRef.current || !loadedPartId || loadedPartId !== activePartId) return;
    const fragment = pendingFragmentRef.current;
    pendingFragmentRef.current = null;
    const frame = requestAnimationFrame(() => scrollToFragment(fragment));
    return () => cancelAnimationFrame(frame);
  }, [activePartId, loadedPartId, scrollToFragment]);

  function requestInlineExplain() {
    if (!selection) return;
    void assist.runInlineAssist('explain', selection);
  }

  function handleCyclePlaybackRate() {
    const next = nextPlaybackRate(playbackRate);
    setPlaybackRate(next);
    readerAudio.setPlaybackRate(next);
  }

  async function handleFinish() {
    if (stateActionInFlightRef.current) return;
    if (!isAuthenticated) {
      openLogin({ reason: 'sync' });
      return;
    }
    stateActionInFlightRef.current = true;
    try {
      await flushAnchorSave();
      const updated = await mutateReadingState({ action: 'finish' });
      setLocalProgressRatio(updated.progressRatio);
      // Refresh before navigating: a cached Library surface can otherwise show
      // the pre-finish card until a manual reload.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: libraryQueryKey.all }),
        queryClient.invalidateQueries({ queryKey: bookDetailQueryKey.all }),
      ]);
      router.push('/library');
    } catch (error) {
      if (isReadingStateRevisionConflict(error)) {
        const refreshed = await refetchState();
        const recovered = refreshed.data;
        if (recovered?.status === 'completed') {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: libraryQueryKey.all }),
            queryClient.invalidateQueries({ queryKey: bookDetailQueryKey.all }),
          ]);
          router.push('/library');
        } else if (recovered) {
          setLocalProgressRatio(recovered.progressRatio);
          const recoveredPartId = recovered.currentPartId ?? activePartId;
          if (recoveredPartId) {
            setActivePartId(recoveredPartId);
            router.replace(`/read/${workId}?part=${encodeURIComponent(recoveredPartId)}`, { scroll: false });
            toast.info(t(locale, 'content.reader.toast.stateRefreshed'));
          }
        }
        return;
      }
      toast.error(formatReaderApiError(error));
    } finally {
      stateActionInFlightRef.current = false;
    }
  }

  const dismissChromeHint = useCallback(() => {
    markReaderChromeHintSeen();
  }, []);

  const isWaitingForReadingStateBootstrap =
    isAuthenticated && !stateQuery.isError && (stateQuery.isPending || (Boolean(partsData) && activePartId === null));

  // Disabled part queries stay isPending in TanStack Query v5; only wait when a part is selected.
  const isLoading =
    partsQuery.isPending || (Boolean(activePartId) && partQuery.isPending) || isWaitingForReadingStateBootstrap;

  // Gate on !isLoading so the 10s timer cannot fire during the skeleton (when the tip is not painted).
  const showChromeHint = chromeHintEligible && !isLoading && !readerChrome.visible && !chromeSuppressed;

  useEffect(() => {
    if (!showChromeHint) return;
    const timer = window.setTimeout(dismissChromeHint, READER_CHROME_HINT_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [dismissChromeHint, showChromeHint]);

  if (isLoading) {
    return (
      <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-background">
        <ReaderPartSkeleton />
      </div>
    );
  }

  if (partsQuery.isError || partQuery.isError || stateQuery.isError || !reader) {
    return (
      <ReaderUnavailable
        onRetry={() => {
          void partsQuery.refetch();
          void partQuery.refetch();
          void stateQuery.refetch();
        }}
        message={
          partsQuery.error
            ? formatReaderApiError(partsQuery.error)
            : partQuery.error
              ? formatReaderApiError(partQuery.error)
              : stateQuery.error
                ? formatReaderApiError(stateQuery.error)
                : undefined
        }
      />
    );
  }

  const currentIndex = partIndex(reader.parts, reader.partId);
  const nextPart = adjacentPart(reader.parts, reader.partId, 'next');
  const prevPart = adjacentPart(reader.parts, reader.partId, 'prev');
  const progressRatio = localProgressRatio ?? stateData?.progressRatio ?? reader.state?.progressRatio ?? 0;
  const chapterLabel =
    reader.parts.length > 1 && currentIndex >= 0 ? `${currentIndex + 1} / ${reader.parts.length}` : null;
  const isDrawerOpen = isAiDrawerOpen;

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-background">
      {showChromeHint ? <ReaderChromeHint visible onDismiss={dismissChromeHint} /> : null}
      <ReaderTocSidebar
        open={isTocOpen}
        onOpenChange={(nextOpen) => {
          setIsTocOpen(nextOpen);
          if (!nextOpen) focusAfterPanelClose(() => document.getElementById('reader-toc-toggle'));
        }}
        reader={{ ...reader, state: reader.state }}
        currentPartId={reader.partId}
        onSelectChapter={(partId) => void navigateToPart(partId, 'navigate')}
      />

      <ReaderHardWordsDock
        count={hardWordEntries.length}
        tocOpen={isTocOpen}
        aiDrawerOpen={isDrawerOpen}
        onOpen={() => setHardWordsSheetOpen(true)}
      />

      <ReaderHardWordsSheet
        open={hardWordsSheetOpen}
        onOpenChange={setHardWordsSheetOpen}
        entries={hardWordEntries}
        onSelectEntry={(entry) => {
          setHardWordsSheetOpen(false);
          const scrollRoot = contentRef.current;
          const body = scrollRoot?.querySelector('.reading-body') ?? null;
          scrollToHardWordItem(scrollRoot, body, entry.anchor);
        }}
      />

      <ReaderChrome
        visible={readerChrome.visible}
        onPointerEnter={readerChrome.onChromePointerEnter}
        onPointerLeave={readerChrome.onChromePointerLeave}
        onChromeInteract={readerChrome.notifyChromeInteraction}
        workTitle={reader.workTitle}
        partTitle={reader.partTitle}
        chapterLabel={chapterLabel}
        progressRatio={progressRatio}
        fontSize={fontSize}
        aiOpen={isDrawerOpen}
        tocOpen={isTocOpen}
        isListening={
          readerAudio.state.status === 'playing' ||
          readerAudio.state.status === 'paused' ||
          readerAudio.state.status === 'loading' ||
          // Error keeps the mini player open with Retry — the headphones
          // toggle must stay pressed so both affordances agree.
          readerAudio.state.status === 'error'
        }
        isBilingual={translate.isActive}
        isBilingualLoading={translate.isLoading}
        onToggleToc={() => {
          setIsTocOpen((v) => !v);
          dismissChromeHint();
        }}
        onToggleFontSize={() => setFontSize((f) => FONT_CYCLE[(FONT_CYCLE.indexOf(f) + 1) % FONT_CYCLE.length]!)}
        onToggleAi={() => {
          if (assist.aiMode === 'drawer') {
            assist.closeAiSurface();
          } else {
            assist.openDrawer();
          }
          dismissChromeHint();
        }}
        onToggleTts={() => {
          readerAudio.toggle();
          dismissChromeHint();
        }}
        onToggleBilingual={() => {
          translate.toggleBilingual();
          dismissChromeHint();
        }}
      />

      <ReaderPart
        partId={reader.partId}
        html={reader.html}
        fontSize={fontSize}
        aiDrawerOpen={isDrawerOpen}
        tocOpen={isTocOpen}
        isBilingual={translate.isActive}
        bilingualData={bilingualData}
        focusedSentenceIndex={selectedSentenceIndex ?? tappedSentenceIndex ?? listeningSentenceIndex}
        onSentenceClick={(idx) => {
          setTappedSentenceIndex((prev) => (prev === idx ? null : idx));
        }}
        inlineGlosses={inlineGlosses}
        onInlineGlossClick={handleInlineGlossClick}
        contentRef={contentRef}
        onSelectText={(payload) => {
          setSelection(payload);
          setSelectedSentenceIndex(payload.sentenceIndex ?? null);
          setDictionaryCard(null);
          assist.closeAiSurface();
          assist.resetInline();
          readerChrome.hide();
        }}
        onClearSelection={() => {
          setSelection(null);
          setSelectedSentenceIndex(null);
        }}
        onTapWord={handleTapWord}
        onTapHardWord={handleTapHardWord}
        onDismissCard={handleDismissCard}
        isCardOpen={() => cardOpenRef.current}
        onCenterTap={() => {
          // A blank tap inside the article already closed an open card; taps
          // outside the article reach here and must close it too.
          if (cardOpenRef.current) {
            handleDismissCard();
            return;
          }
          readerChrome.toggleFromReaderContent();
          dismissChromeHint();
          if (selection && assist.aiMode !== 'inline') clearSelectionUi();
        }}
        onContentLink={handleContentLink}
        onBilingualRetry={() => void translate.startTranslate()}
        onScroll={(event) => {
          scheduleAnchorSave(scrollPositionRatio(event.currentTarget));
        }}
        footer={
          <ReaderChapterNav
            parts={reader.parts}
            currentPartId={reader.partId}
            nextTitle={nextPart?.title ?? null}
            hasNext={Boolean(nextPart)}
            isLastChapter={!nextPart}
            onPrevious={() => {
              if (prevPart) void navigateToPart(prevPart.id, 'navigate');
            }}
            onNext={() => {
              if (nextPart) void navigateToPart(reader.partId, 'complete_chapter', nextPart.id);
            }}
            onFinish={() => void handleFinish()}
          />
        }
      />

      <ReaderSelectionToolbar
        visible={Boolean(selection) && assist.aiMode === 'closed' && !dictionaryCard}
        rect={selection?.rect}
        top={selection?.top ?? 0}
        left={selection?.left ?? 0}
        onExplain={requestInlineExplain}
        onCopy={() => {
          const quote = selection?.quote?.trim();
          if (!quote) return;
          void navigator.clipboard.writeText(quote).catch(() => undefined);
        }}
        onClose={(restoreFocus) => {
          clearSelectionUi();
          if (restoreFocus) {
            requestAnimationFrame(() => contentRef.current?.querySelector('article')?.focus({ preventScroll: true }));
          }
        }}
      />

      <ReaderDictionaryView
        open={Boolean(dictionaryCard)}
        word={dictionaryCard?.word ?? ''}
        entry={dictionaryQuery.data}
        isLoading={dictionaryQuery.isPending}
        isError={dictionaryQuery.isError}
        contextSentence={dictionaryCard?.contextSentence}
        onRetry={() => void dictionaryQuery.refetch()}
        rect={dictionaryCard?.rect}
        top={dictionaryCard?.top}
        left={dictionaryCard?.left}
        onAskAi={(word, contextSentence) => {
          const currentSelection = selection ?? {
            quote: word,
            paragraphId: `${activePartId}-p1`,
            contextSentence,
            rect: dictionaryCard?.rect,
            top: dictionaryCard?.top ?? 0,
            left: dictionaryCard?.left ?? 0,
          };
          setDictionaryCard(null);
          void assist.runInlineAssist('ask', currentSelection, formatDictionaryWordDeepDivePrompt(word, locale));
        }}
        onClose={() => {
          setDictionaryCard(null);
          clearSelectionState();
        }}
      />

      <ReaderAiInline
        open={isInlineOpen}
        quote={assist.inlineSession?.quote ?? ''}
        answer={assist.inlineSession?.answer ?? ''}
        streaming={assist.isInlineStreaming}
        canOpenDrawer={Boolean(assist.inlineSession?.conversationId)}
        error={assist.error}
        rect={assist.inlineSession?.rect}
        top={(assist.inlineSession?.top ?? 0) + 48}
        left={assist.inlineSession?.left ?? 0}
        onSubmitQuestion={assist.submitInlineQuestion}
        onRetry={assist.retryInlineAssist}
        onClose={() => {
          assist.closeAiSurface();
          clearSelectionUi();
          focusAfterPanelClose(() => contentRef.current?.querySelector('article') ?? null);
        }}
        onOpenDrawer={assist.openInlineConversationInDrawer}
      />

      <ReaderAiDrawer
        open={isDrawerOpen}
        quote={selection?.quote ?? assist.activeQuote}
        messages={assist.messages}
        suggestions={assist.suggestions}
        conversations={assist.conversations}
        activeConversationId={assist.activeConversationId}
        isHistoryLoading={assist.isHistoryLoading}
        historyError={assist.historyError}
        onRetryHistory={() => void assist.refetchHistory()}
        isSending={assist.isDrawerSending}
        error={assist.error}
        onOpenChange={(open) => {
          if (open) {
            assist.openDrawer();
            return;
          }
          assist.closeAiSurface();
          focusAfterPanelClose(() => document.getElementById('reader-ai-toggle'));
        }}
        onSend={(text) => {
          const currentSelection = selection;
          clearSelectionUi();
          assist.clearActiveQuote();
          void assist.sendDrawerMessage(text, currentSelection);
        }}
        onClearQuote={() => {
          clearSelectionUi();
          assist.clearActiveQuote();
        }}
        onSelectConversation={(conversationId) => void assist.restoreConversation(conversationId)}
        onRefreshHistory={() => void assist.refetchHistory()}
        onStartNewConversation={() => {
          assist.startNewDrawerConversation();
          clearSelectionUi();
        }}
      />

      {/* Mounted only while listening so the collapsed/expanded state resets on stop. */}
      {readerAudio.state.status !== 'idle' && (
        <ReaderTts
          status={readerAudio.state.status}
          playbackRate={playbackRate}
          tocOpen={isTocOpen}
          audioRole={readerAudio.state.role}
          coverUrl={coverUrlFromAssetId(reader.coverAssetId)}
          workTitle={reader.workTitle}
          getChapterProgress={readerAudio.getChapterProgress}
          onToggle={readerAudio.toggle}
          onCyclePlaybackRate={handleCyclePlaybackRate}
          onSelectRole={readerAudio.selectRole}
        />
      )}
    </div>
  );
}
