const RECENT_SEARCHES_KEY = "gitinsight:recent-searches";
const MAX_RECENT_SEARCHES = 5;

export function readRecentSearches(): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(username: string): string[] {
  const cleaned = username.trim();
  if (!cleaned || typeof window === "undefined") {
    return [];
  }

  const existing = readRecentSearches().filter(
    (item) => item.toLowerCase() !== cleaned.toLowerCase(),
  );
  const next = [cleaned, ...existing].slice(0, MAX_RECENT_SEARCHES);

  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in private mode.
  }

  return next;
}
