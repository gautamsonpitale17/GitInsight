import "server-only";

import {
  extractGitHubRateLimitResetAt,
  isGitHubRateLimitResponse,
} from "@/lib/rate-limit-env";

export const GITHUB_API_BASE_URL = "https://api.github.com";

const GITHUB_USER_AGENT =
  process.env.GITHUB_USER_AGENT ?? "GitInsight/1.0 (+https://github.com/gitinsight)";

const RATE_LIMIT_STATE_GLOBAL_KEY = "__gitInsightGitHubRateLimitState";
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60 * 60 * 1000;
const UNAUTH_GRAPHQL_COOLDOWN_MS = 5 * 60 * 1000;

interface GitHubRateLimitCooldownState {
  tokenRateLimitedUntilMs: number;
  unauthRateLimitedUntilMs: number;
  unauthGraphqlBlockedUntilMs: number;
  unauthGraphqlStatus: number;
}

export interface FetchGitHubOptions {
  /** Skip unauthenticated fallback (required for endpoints like GitHub GraphQL). */
  requireAuth?: boolean;
}

function getRateLimitCooldownState(): GitHubRateLimitCooldownState {
  const globalStore = globalThis as Record<string, unknown>;
  const existing = globalStore[RATE_LIMIT_STATE_GLOBAL_KEY];
  if (existing && typeof existing === "object") {
    return existing as GitHubRateLimitCooldownState;
  }

  const created: GitHubRateLimitCooldownState = {
    tokenRateLimitedUntilMs: 0,
    unauthRateLimitedUntilMs: 0,
    unauthGraphqlBlockedUntilMs: 0,
    unauthGraphqlStatus: 401,
  };
  globalStore[RATE_LIMIT_STATE_GLOBAL_KEY] = created;
  return created;
}

function resolveRateLimitUntilMs(response: Response, nowMs: number): number {
  const resetAt = extractGitHubRateLimitResetAt(response);
  if (!resetAt) {
    return nowMs + DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  }

  const parsedMs = new Date(resetAt).getTime();
  return Number.isFinite(parsedMs) && parsedMs > nowMs
    ? parsedMs
    : nowMs + DEFAULT_RATE_LIMIT_COOLDOWN_MS;
}

function buildSyntheticGitHubErrorResponse(untilMs: number, status = 403): Response {
  const resetSeconds = Math.ceil(untilMs / 1000);
  const message =
    status === 401
      ? "This endpoint requires you to be authenticated."
      : "API rate limit exceeded (cached cooldown).";

  return new Response(JSON.stringify({ message }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "x-ratelimit-remaining": "0",
      "x-ratelimit-reset": String(resetSeconds),
    },
  });
}

export function resolveGitHubUrl(pathOrUrl: string): string {
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${GITHUB_API_BASE_URL}${pathOrUrl}`;
}

export function buildGitHubHeaders(options?: { token?: string | null }): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": GITHUB_USER_AGENT,
  };

  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  return headers;
}

function mergeHeaders(base: HeadersInit, extra?: HeadersInit): HeadersInit {
  const merged = new Headers(base);
  if (extra) {
    new Headers(extra).forEach((value, key) => {
      merged.set(key, value);
    });
  }
  return merged;
}

/** Fetch GitHub API; retries REST without auth when the token is rate-limited. */
export async function fetchGitHub(
  pathOrUrl: string,
  init?: RequestInit,
  options?: FetchGitHubOptions,
): Promise<Response> {
  const url = resolveGitHubUrl(pathOrUrl);
  const token = process.env.GITHUB_TOKEN?.trim() || null;
  const requireAuth = options?.requireAuth ?? false;
  const nowMs = Date.now();
  const state = getRateLimitCooldownState();

  const requestInit: RequestInit = {
    ...init,
    cache: init?.cache ?? "no-store",
  };

  if (token) {
    if (nowMs < state.tokenRateLimitedUntilMs) {
      if (requireAuth) {
        return buildSyntheticGitHubErrorResponse(state.tokenRateLimitedUntilMs, 403);
      }
    } else {
      const authedResponse = await fetch(url, {
        ...requestInit,
        headers: mergeHeaders(buildGitHubHeaders({ token }), init?.headers),
      });

      if (!isGitHubRateLimitResponse(authedResponse)) {
        return authedResponse;
      }

      state.tokenRateLimitedUntilMs = resolveRateLimitUntilMs(authedResponse, nowMs);

      if (requireAuth) {
        return authedResponse;
      }

      await authedResponse.body?.cancel().catch(() => undefined);
    }
  }

  if (nowMs < state.unauthRateLimitedUntilMs) {
    return buildSyntheticGitHubErrorResponse(state.unauthRateLimitedUntilMs, 403);
  }

  if (requireAuth && nowMs < state.unauthGraphqlBlockedUntilMs) {
    return buildSyntheticGitHubErrorResponse(
      state.unauthGraphqlBlockedUntilMs,
      state.unauthGraphqlStatus,
    );
  }

  const unauthResponse = await fetch(url, {
    ...requestInit,
    headers: mergeHeaders(buildGitHubHeaders({ token: null }), init?.headers),
  });

  if (isGitHubRateLimitResponse(unauthResponse)) {
    const untilMs = resolveRateLimitUntilMs(unauthResponse, nowMs);
    state.unauthRateLimitedUntilMs = untilMs;
    if (requireAuth) {
      state.unauthGraphqlBlockedUntilMs = untilMs;
      state.unauthGraphqlStatus = 403;
    }
  } else if (requireAuth && unauthResponse.status === 401) {
    state.unauthGraphqlBlockedUntilMs = nowMs + UNAUTH_GRAPHQL_COOLDOWN_MS;
    state.unauthGraphqlStatus = 401;
  }

  return unauthResponse;
}

export function getGitHubRateLimitResetAt(response: Response): string | null {
  return extractGitHubRateLimitResetAt(response);
}
