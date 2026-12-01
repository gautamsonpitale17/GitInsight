import { redis } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = performance.now();
  let cacheBackend: "upstash" | "memory" =
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
      ? "upstash"
      : "memory";

  try {
    await redis.ttl("gi:health:probe");
  } catch {
    cacheBackend = "memory";
  }

  return Response.json(
    {
      status: "ok",
      cacheBackend,
      latencyMs: Math.round(performance.now() - startedAt),
      timestamp: new Date().toISOString(),
    },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
