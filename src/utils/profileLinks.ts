const FEED_SCROLL_KEY = 'savoru_feed_scroll_y';
const FEED_SCROLL_PENDING_KEY = 'savoru_feed_restore_pending';

export function getProfilePath(targetUserIdOrUsername: string, currentUser?: { id?: string; username?: string } | null): string {
  const clean = String(targetUserIdOrUsername || '').trim();
  if (!clean || clean === 'anon-user') {
    return '/';
  }
  if (
    currentUser &&
    ((currentUser.id && clean === currentUser.id) ||
      (currentUser.username && clean.toLowerCase() === currentUser.username.toLowerCase()))
  ) {
    return '/profile';
  }
  return `/users/${encodeURIComponent(clean)}`;
}

export function saveFeedScrollPosition(): void {
  try {
    sessionStorage.setItem(FEED_SCROLL_KEY, String(window.scrollY || 0));
    sessionStorage.setItem(FEED_SCROLL_PENDING_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function consumeSavedFeedScrollPosition(): number | null {
  try {
    const pending = sessionStorage.getItem(FEED_SCROLL_PENDING_KEY);
    if (pending !== '1') return null;
    sessionStorage.removeItem(FEED_SCROLL_PENDING_KEY);
    const raw = sessionStorage.getItem(FEED_SCROLL_KEY);
    const y = raw ? Number(raw) : 0;
    return Number.isFinite(y) && y > 0 ? y : null;
  } catch {
    return null;
  }
}
