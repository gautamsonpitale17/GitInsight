import { apiErrorResponse, apiJsonResponse } from "@/lib/api-route";
import { isCacheWarmRequest } from "@/lib/cache";
import { warmGithubApiCache } from "@/lib/cache-warm";
import { handleGithubApiRouteError } from "@/lib/github-route";
import {
  getCachedUserProfile,
  RateLimitExceededError,
} from "@/lib/github-services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get("username")?.trim();

    if (!username) {
      return apiErrorResponse({ error: "username query parameter is required" }, 400, { request });
    }

    const { data: profile, status } = await getCachedUserProfile(username, {
      skipWrite: isCacheWarmRequest(request),
    });

    if (status === "MISS") {
      warmGithubApiCache(username);
    }

    return apiJsonResponse(
      profile,
      { sMaxAge: 300, staleWhileRevalidate: 2700 },
      { headers: { "X-Cache": status }, request },
    );
  } catch (error) {
    if (error instanceof RateLimitExceededError) {
      return apiErrorResponse(
        {
          error: "Rate limit exceeded",
          resetAt: error.resetAt,
        },
        429,
        { request },
      );
    }

    return handleGithubApiRouteError(error, request);
  }
}
