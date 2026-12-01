import { apiErrorResponse, apiJsonResponse } from "@/lib/api-route";
import { isCacheWarmRequest } from "@/lib/cache";
import { handleGithubApiRouteError } from "@/lib/github-route";
import {
  getCachedUserNetwork,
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

    const { data: payload, status } = await getCachedUserNetwork(username, {
      skipWrite: isCacheWarmRequest(request),
    });

    return apiJsonResponse(payload, { sMaxAge: 600 }, { headers: { "X-Cache": status }, request });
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

    if (
      error instanceof Error &&
      "rateLimited" in error &&
      (error as Error & { rateLimited: boolean }).rateLimited
    ) {
      return apiErrorResponse(
        {
          error: "Rate limit exceeded",
          resetAt: (error as Error & { resetAt?: string | null }).resetAt ?? null,
        },
        429,
        { request },
      );
    }

    return handleGithubApiRouteError(error, request);
  }
}
