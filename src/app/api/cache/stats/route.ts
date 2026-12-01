import { cacheFreshKey, CacheKeys, getRateLimitState, redis } from "@/lib/cache";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const REDIS_KEY_MISSING_TTL = -2;

type CacheKeyStats = {
  hit: boolean;
  ttl: number;
};

type CacheStatsResponse = {
  keys: Record<string, CacheKeyStats>;
  rateLimit: Awaited<ReturnType<typeof getRateLimitState>>;
};

function isAuthorized(request: Request): boolean {
  if (process.env.NODE_ENV === "development" && request.headers.get("X-Debug") === "true") {
    return true;
  }

  const expected = process.env.CACHE_SECRET;
  if (!expected) {
    return false;
  }

  const provided = request.headers.get("X-Cache-Secret");
  if (!provided || provided.length !== expected.length) {
    return false;
  }

  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) {
    mismatch |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return mismatch === 0;
}

async function getKeyStats(redisKey: string): Promise<CacheKeyStats> {
  const ttl = await redis.ttl(redisKey);
  return {
    hit: ttl !== REDIS_KEY_MISSING_TTL,
    ttl,
  };
}

function buildUsernameKeySpecs(username: string): Array<{ name: string; redisKey: string }> {
  const userKey = CacheKeys.user(username);
  const eventsKey = CacheKeys.events(username);
  const contributionsKey = CacheKeys.contributions(username);

  return [
    { name: "user", redisKey: userKey },
    { name: "user:fresh", redisKey: cacheFreshKey(userKey) },
    { name: "social", redisKey: CacheKeys.social(username) },
    { name: "repos", redisKey: CacheKeys.repos(username) },
    { name: "languages", redisKey: CacheKeys.languages(username) },
    { name: "events", redisKey: eventsKey },
    { name: "events:fresh", redisKey: cacheFreshKey(eventsKey) },
    { name: "contributions", redisKey: contributionsKey },
    { name: "contributions:fresh", redisKey: cacheFreshKey(contributionsKey) },
    { name: "stars", redisKey: CacheKeys.stars(username) },
    { name: "streaks", redisKey: CacheKeys.streaks(username) },
    { name: "network", redisKey: CacheKeys.network(username) },
  ];
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const username = searchParams.get("username")?.trim();

  if (!username) {
    return Response.json({ error: "username query parameter is required" }, { status: 400 });
  }

  const keySpecs = buildUsernameKeySpecs(username);

  const [keyEntries, rateLimit] = await Promise.all([
    Promise.all(
      keySpecs.map(async ({ name, redisKey }) => {
        const stats = await getKeyStats(redisKey);
        return [name, stats] as const;
      }),
    ),
    getRateLimitState(),
  ]);

  const body: CacheStatsResponse = {
    keys: Object.fromEntries(keyEntries),
    rateLimit,
  };

  return Response.json(body, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
