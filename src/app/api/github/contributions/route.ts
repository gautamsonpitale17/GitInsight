import { fetchUserContributions } from "@/lib/contributions";
import { apiErrorResponse, apiJsonResponse } from "@/lib/api-route";
import { cacheWithSWR, CacheKeys, isCacheWarmRequest } from "@/lib/cache";
import { handleGithubApiRouteError, UserNotFoundError } from "@/lib/github-route";
import { GITHUB_API_TIMEOUT_MS, withTimeout } from "@/lib/timeout";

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

    const { data, status } = await cacheWithSWR(
      CacheKeys.contributions(username),
      () =>
        withTimeout(
          fetchUserContributions(username, {
            onUserNotFound: () => {
              throw new UserNotFoundError();
            },
          }),
          GITHUB_API_TIMEOUT_MS,
        ),
      300,
      3600,
      { skipWrite: isCacheWarmRequest(request) },
    );

    return apiJsonResponse(
      data,
      { sMaxAge: 300, staleWhileRevalidate: 3300 },
      { headers: { "X-Cache": status }, request },
    );
  } catch (error) {
    return handleGithubApiRouteError(error, request);
  }
}
