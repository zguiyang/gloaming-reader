export const PUBLIC_BETA_GITHUB_ISSUES_URL = 'https://github.com/zguiyang/gloaming-reader/issues';

export const PUBLIC_BETA_FEEDBACK_EMAIL = 'zhaoguiyang18@outlook.com';

export const PUBLIC_BETA_FEEDBACK_MAILTO = `mailto:${PUBLIC_BETA_FEEDBACK_EMAIL}`;

export const PUBLIC_BETA_ANNOUNCEMENT_STORAGE_KEY = 'gloaming.publicBetaAnnouncement.dismissed';

const DISMISSED_VALUE = '1';

const listeners = new Set<() => void>();

function emitPublicBetaAnnouncementChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribePublicBetaAnnouncement(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

/** Client snapshot: show until dismissed once in this browser. */
export function getPublicBetaAnnouncementVisible(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return localStorage.getItem(PUBLIC_BETA_ANNOUNCEMENT_STORAGE_KEY) !== DISMISSED_VALUE;
  } catch {
    return false;
  }
}

/** SSR / hydration: never show until the client store is read. */
export function getPublicBetaAnnouncementServerSnapshot(): boolean {
  return false;
}

export function dismissPublicBetaAnnouncement(): void {
  try {
    localStorage.setItem(PUBLIC_BETA_ANNOUNCEMENT_STORAGE_KEY, DISMISSED_VALUE);
  } catch {
    // localStorage may throw in private mode.
  }
  emitPublicBetaAnnouncementChange();
}
