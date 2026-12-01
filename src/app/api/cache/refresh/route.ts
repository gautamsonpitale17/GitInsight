import { CacheKeys, getUsernameCacheKeys, redis } from "@/lib/cache";
import { getClientIp } from "@/lib/export-rate-limit";
import { isRateLimitEnforced } from "@/lib/rate-limit-env";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const REFRESH_RATE_LIMIT_MAX = 10;
const REFRESH_RATE_LIMIT_WINDOW_SECONDS = 300;

async function checkRefreshRateLimit(request: Request): Promise<boolean> {
  if (!isRateLimitEnforced()) {
    return true;
  }

  const ip = getClientIp(request).toLowerCase().replace(/[^a-z0-9.:_-]/g, "_").slice(0, 128);
  const key = CacheKeys.refreshRateLimit(ip);
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, REFRESH_RATE_LIMIT_WINDOW_SECONDS);
  }
  return count <= REFRESH_RATE_LIMIT_MAX;
}

/** Clears cached dashboard data for a username (user-initiated refresh). */
export async function POST(request: Request) {
  const allowed = await checkRefreshRateLimit(request);
  if (!allowed) {
    return Response.json(
      { error: "Too many refresh requests. Please wait a few minutes." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const username =
    typeof body === "object" && body !== null && "username" in body
      ? (body as { username: unknown }).username
      : undefined;

  if (typeof username !== "string" || !username.trim()) {
    return Response.json({ error: "username must be a non-empty string" }, { status: 400 });
  }

  const normalized = username.trim();
  const keys = getUsernameCacheKeys(normalized);

  await redis.del(...keys);

  return Response.json({ refreshed: true, username: normalized, invalidated: keys });
}
