import "server-only";

import { after } from "next/server";
import { Redis } from "@upstash/redis/cloudflare";

interface MemoryCacheEntry {
  value: unknown;
  expiresAtMs: number;
}

const MEMORY_CACHE_MAX_ENTRIES = 500;
const MEMORY_CACHE_GLOBAL_KEY = "__gitInsightMemoryCache";
const MEMORY_LIST_GLOBAL_KEY = "__gitInsightMemoryListCache";

function getMemoryCacheStore(): Map<string, MemoryCacheEntry> {
  const globalStore = globalThis as Record<string, unknown>;
  const existing = globalStore[MEMORY_CACHE_GLOBAL_KEY];
  if (existing instanceof Map) {
    return existing as Map<string, MemoryCacheEntry>;
  }

  const created = new Map<string, MemoryCacheEntry>();
  globalStore[MEMORY_CACHE_GLOBAL_KEY] = created;
  return created;
}

function getMemoryListStore(): Map<string, { values: unknown[]; expiresAtMs: number }> {
  const globalStore = globalThis as Record<string, unknown>;
  const existing = globalStore[MEMORY_LIST_GLOBAL_KEY];
  if (existing instanceof Map) {
    return existing as Map<string, { values: unknown[]; expiresAtMs: number }>;
  }

  const created = new Map<string, { values: unknown[]; expiresAtMs: number }>();
  globalStore[MEMORY_LIST_GLOBAL_KEY] = created;
  return created;
}

function readMemoryEntry(store: Map<string, MemoryCacheEntry>, key: string): MemoryCacheEntry | null {
  const entry = store.get(key);
  if (!entry) {
    return null;
  }

  if (Date.now() >= entry.expiresAtMs) {
    store.delete(key);
    return null;
  }

  return entry;
}

function writeMemoryEntry(
  store: Map<string, MemoryCacheEntry>,
  key: string,
  ttlSeconds: number,
  value: unknown,
): void {
  if (store.size >= MEMORY_CACHE_MAX_ENTRIES && !store.has(key)) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }

  store.set(key, {
    value,
    expiresAtMs: Date.now() + Math.max(1, ttlSeconds) * 1000,
  });
}

function createInMemoryRedisFallback(): Redis {
  const store = getMemoryCacheStore();
  const listStore = getMemoryListStore();

  return {
    get: async <T>(key: string) => {
      const entry = readMemoryEntry(store, key);
      return entry ? (entry.value as T) : null;
    },
    mget: async <T extends unknown[]>(...keys: string[]) =>
      keys.map((key) => {
        const entry = readMemoryEntry(store, key);
        return entry ? entry.value : null;
      }) as T,
    setex: async (key: string, ttlSeconds: number, value: unknown) => {
      writeMemoryEntry(store, key, ttlSeconds, value);
      return "OK";
    },
    incr: async (key: string) => {
      const existing = readMemoryEntry(store, key);
      const current = typeof existing?.value === "number" ? existing.value : Number(existing?.value ?? 0);
      const next = Number.isFinite(current) ? current + 1 : 1;
      const ttlSeconds = existing
        ? Math.max(1, Math.ceil((existing.expiresAtMs - Date.now()) / 1000))
        : 3600;
      writeMemoryEntry(store, key, ttlSeconds, next);
      return next;
    },
    expire: async (key: string, ttlSeconds: number) => {
      const entry = readMemoryEntry(store, key);
      if (entry) {
        entry.expiresAtMs = Date.now() + Math.max(1, ttlSeconds) * 1000;
        return 1;
      }
      const listEntry = listStore.get(key);
      if (listEntry) {
        listEntry.expiresAtMs = Date.now() + Math.max(1, ttlSeconds) * 1000;
        return 1;
      }
      return 0;
    },
    lpush: async (key: string, ...elements: unknown[]) => {
      const existing = listStore.get(key);
      const validExisting =
        existing && Date.now() < existing.expiresAtMs ? existing.values : [];
      const nextValues = [...elements.reverse(), ...validExisting];
      listStore.set(key, {
        values: nextValues,
        expiresAtMs: existing?.expiresAtMs ?? Date.now() + 86_400_000,
      });
      return nextValues.length;
    },
    ltrim: async (key: string, start: number, stop: number) => {
      const existing = listStore.get(key);
      if (!existing || Date.now() >= existing.expiresAtMs) {
        return "OK";
      }
      const end = stop < 0 ? existing.values.length + stop + 1 : stop + 1;
      existing.values = existing.values.slice(Math.max(0, start), end);
      return "OK";
    },
    del: async (...keys: string[]) => {
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) {
          deleted += 1;
        }
        if (listStore.delete(key)) {
          deleted += 1;
        }
      }
      return deleted;
    },
    ttl: async (key: string) => {
      const entry = readMemoryEntry(store, key);
      if (!entry) {
        return -2;
      }
      return Math.max(1, Math.ceil((entry.expiresAtMs - Date.now()) / 1000));
    },
    pipeline: () => {
      const ops: Array<{ key: string; ttlSeconds: number; value: unknown }> = [];
      const chain = {
        setex(key: string, ttlSeconds: number, value: unknown) {
          ops.push({ key, ttlSeconds, value });
          return chain;
        },
        async exec() {
          for (const op of ops) {
            writeMemoryEntry(store, op.key, op.ttlSeconds, op.value);
          }
          return ops.map(() => "OK");
        },
      };
      return chain;
    },
  } as unknown as Redis;
}

function createRedisClient(): Redis {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    return new Redis({ url, token });
  }

  return createInMemoryRedisFallback();
}

let redisClient: Redis | undefined;

export function getRedis(): Redis {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
}

/** @deprecated Use {@link getRedis}; kept for existing imports. */
export const redis: Redis = new Proxy({} as Redis, {
  get(_target, property, receiver) {
    return Reflect.get(getRedis(), property, receiver);
  },
});

export const CacheKeys = {
  user: (username: string) => `gi:user:${username.toLowerCase()}`,
  social: (username: string) => `gi:social:${username.toLowerCase()}`,
  repos: (username: string) => `gi:repos:${username.toLowerCase()}`,
  languages: (username: string) => `gi:langs:${username.toLowerCase()}`,
  events: (username: string) => `gi:events:${username.toLowerCase()}`,
  stars: (username: string) => `gi:stars:${username.toLowerCase()}`,
  streaks: (username: string) => `gi:streaks:${username.toLowerCase()}`,
  contributions: (username: string) => `gi:contributions:${username.toLowerCase()}`,
  network: (username: string) => `gi:network:${username.toLowerCase()}`,
  rateLimit: () => "gi:ratelimit:global",
  exportRateLimit: (ip: string) => `gi:export:${ip}`,
  refreshRateLimit: (ip: string) => `gi:refresh:${ip}`,
} as const;

export function getUsernameCacheKeys(username: string): string[] {
  const userKey = CacheKeys.user(username);
  const eventsKey = CacheKeys.events(username);
  const contributionsKey = CacheKeys.contributions(username);

  return [
    userKey,
    cacheFreshKey(userKey),
    CacheKeys.social(username),
    CacheKeys.repos(username),
    CacheKeys.languages(username),
    eventsKey,
    cacheFreshKey(eventsKey),
    contributionsKey,
    cacheFreshKey(contributionsKey),
    CacheKeys.stars(username),
    CacheKeys.streaks(username),
    CacheKeys.network(username),
  ];
}

export type CacheStatus = "HIT" | "STALE" | "MISS";

export type DashboardCacheSection =
  | "profile"
  | "repos"
  | "languages"
  | "activity"
  | "contributions"
  | "streaks"
  | "network"
  | "starred";

const DASHBOARD_CACHE_SECTIONS: readonly DashboardCacheSection[] = [
  "profile",
  "repos",
  "languages",
  "activity",
  "contributions",
  "streaks",
  "network",
  "starred",
] as const;

const DASHBOARD_SECTION_REDIS_KEY: Record<
  DashboardCacheSection,
  (username: string) => string
> = {
  profile: CacheKeys.user,
  repos: CacheKeys.repos,
  languages: CacheKeys.languages,
  activity: CacheKeys.events,
  contributions: CacheKeys.contributions,
  streaks: CacheKeys.streaks,
  network: CacheKeys.network,
  starred: CacheKeys.stars,
};

const SWR_DASHBOARD_SECTIONS = new Set<DashboardCacheSection>([
  "profile",
  "activity",
  "contributions",
]);

const REDIS_COLD_CONNECTION_MS = 2_000;
const warnedColdRedisOperations = new Set<string>();

export function cacheFreshKey(key: string): string {
  return `${key}:fresh`;
}

export function isCacheWarmRequest(request: Request): boolean {
  return request.headers.get("X-Cache-Warm") === "true";
}

export interface CacheOptions {
  skipWrite?: boolean;
}

export interface DashboardCacheEntry<T = unknown> {
  data: T | null;
  status: CacheStatus;
}

export type DashboardCacheBatch = Record<DashboardCacheSection, DashboardCacheEntry>;

export interface PipelineCacheEntry {
  key: string;
  value: unknown;
  ttlSeconds: number;
  freshTtlSeconds?: number;
}

interface RateLimitState {
  remaining: number;
  resetAt: number;
}

function warnIfColdRedisConnection(operation: string, durationMs: number): void {
  if (
    process.env.NODE_ENV !== "development" ||
    durationMs <= REDIS_COLD_CONNECTION_MS ||
    warnedColdRedisOperations.has(operation)
  ) {
    return;
  }

  warnedColdRedisOperations.add(operation);
  console.warn(
    `[redis] Slow Redis request (${durationMs.toFixed(0)}ms) during ${operation}. Subsequent calls are not logged.`,
  );
}

async function withRedisConnectionCheck<T>(
  operation: string,
  action: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now();
  try {
    return await action();
  } finally {
    warnIfColdRedisConnection(operation, performance.now() - startedAt);
  }
}

function resolveSWRStatus(value: unknown, isFresh: unknown): CacheStatus {
  if (value === null) {
    return "MISS";
  }

  if (isFresh !== null) {
    return "HIT";
  }

  return "STALE";
}

function resolveSimpleStatus(value: unknown): CacheStatus {
  return value === null ? "MISS" : "HIT";
}

function buildDashboardMgetKeys(username: string): {
  keys: string[];
  sectionKeyIndex: Record<DashboardCacheSection, number>;
  freshKeyIndex: Partial<Record<DashboardCacheSection, number>>;
} {
  const keys: string[] = [];
  const sectionKeyIndex = {} as Record<DashboardCacheSection, number>;
  const freshKeyIndex: Partial<Record<DashboardCacheSection, number>> = {};

  for (const section of DASHBOARD_CACHE_SECTIONS) {
    sectionKeyIndex[section] = keys.length;
    keys.push(DASHBOARD_SECTION_REDIS_KEY[section](username));

    if (SWR_DASHBOARD_SECTIONS.has(section)) {
      freshKeyIndex[section] = keys.length;
      keys.push(cacheFreshKey(DASHBOARD_SECTION_REDIS_KEY[section](username)));
    }
  }

  return { keys, sectionKeyIndex, freshKeyIndex };
}

/** Batch-read all dashboard cache keys (plus SWR fresh markers) in one mget. */
export async function getDashboardCacheBatch(username: string): Promise<DashboardCacheBatch> {
  const normalizedUsername = username.trim();
  const { keys, sectionKeyIndex, freshKeyIndex } = buildDashboardMgetKeys(normalizedUsername);

  const values = await withRedisConnectionCheck("dashboard mget", () => redis.mget(...keys));

  const batch = {} as DashboardCacheBatch;

  for (const section of DASHBOARD_CACHE_SECTIONS) {
    const value = values[sectionKeyIndex[section]] ?? null;
    const freshIndex = freshKeyIndex[section];
    const status =
      freshIndex === undefined
        ? resolveSimpleStatus(value)
        : resolveSWRStatus(value, values[freshIndex] ?? null);

    batch[section] = {
      data: value === null ? null : value,
      status,
    };
  }

  return batch;
}

export async function pipelineStoreCacheEntries(entries: PipelineCacheEntry[]): Promise<void> {
  if (entries.length === 0) {
    return;
  }

  await withRedisConnectionCheck("dashboard cache pipeline", async () => {
    const pipeline = redis.pipeline();

    for (const entry of entries) {
      pipeline.setex(entry.key, entry.ttlSeconds, entry.value);
      if (entry.freshTtlSeconds !== undefined) {
        pipeline.setex(cacheFreshKey(entry.key), entry.freshTtlSeconds, 1);
      }
    }

    await pipeline.exec();
  });
}

export async function getRateLimitState(): Promise<RateLimitState | null> {
  const state = await redis.get<RateLimitState>(CacheKeys.rateLimit());
  return state ?? null;
}

export async function setRateLimitState(remaining: number, resetAt: number): Promise<void> {
  const ttlSeconds = Math.max(1, resetAt - Math.floor(Date.now() / 1000));
  await redis.setex(CacheKeys.rateLimit(), ttlSeconds, { remaining, resetAt });
}

const inFlight = new Map<string, Promise<unknown>>();

/** Coalesces concurrent fetches for the same key (e.g. parallel dashboard sections). */
export async function dedupeInFlightRequest<T>(
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  if (inFlight.has(key)) {
    return (await inFlight.get(key)) as T;
  }

  const promise = fetcher();
  inFlight.set(key, promise);

  try {
    return await promise;
  } finally {
    inFlight.delete(key);
  }
}

export async function cache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlSeconds: number,
  options?: CacheOptions,
): Promise<{ data: T; status: CacheStatus }> {
  const cached = await redis.get<T>(key);
  if (cached !== null) {
    return { data: cached, status: "HIT" };
  }

  const fresh = await dedupeInFlightRequest(key, fetcher);
  if (!options?.skipWrite) {
    await redis.setex(key, ttlSeconds, fresh);
  }
  return { data: fresh, status: "MISS" };
}

async function storeSWRValue<T>(
  key: string,
  value: T,
  ttlSeconds: number,
  staleTtlSeconds: number,
): Promise<void> {
  await pipelineStoreCacheEntries([
    { key, value, ttlSeconds: staleTtlSeconds, freshTtlSeconds: ttlSeconds },
  ]);
}

export function scheduleBackgroundRevalidation<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlSeconds: number,
  staleTtlSeconds: number,
): void {
  const revalidate = async () => {
    try {
      const fresh = await dedupeInFlightRequest(key, fetcher);
      await storeSWRValue(key, fresh, ttlSeconds, staleTtlSeconds);
    } catch {
      // Keep serving stale data if background revalidation fails.
    }
  };

  try {
    after(revalidate);
  } catch {
    if (typeof setImmediate === "function") {
      setImmediate(() => {
        void revalidate();
      });
    } else {
      void Promise.resolve().then(revalidate);
    }
  }
}

export async function cacheWithSWR<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlSeconds: number,
  staleTtlSeconds: number,
  options?: CacheOptions,
): Promise<{ data: T; status: CacheStatus }> {
  const freshKey = cacheFreshKey(key);
  const [value, isFresh] = await Promise.all([redis.get<T>(key), redis.get(freshKey)]);

  if (isFresh !== null && value !== null) {
    return { data: value, status: "HIT" };
  }

  if (value !== null) {
    scheduleBackgroundRevalidation(key, fetcher, ttlSeconds, staleTtlSeconds);
    return { data: value, status: "STALE" };
  }

  const fresh = await dedupeInFlightRequest(key, fetcher);
  if (!options?.skipWrite) {
    await storeSWRValue(key, fresh, ttlSeconds, staleTtlSeconds);
  }
  return { data: fresh, status: "MISS" };
}
