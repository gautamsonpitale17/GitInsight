import { apiErrorResponse, apiJsonResponse } from "@/lib/api-route";
import { isCacheWarmRequest } from "@/lib/cache";
import { handleGithubApiRouteError } from "@/lib/github-route";
import { getCachedUserLanguages } from "@/lib/github-services";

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

    const { data, status } = await getCachedUserLanguages(username, {
      skipWrite: isCacheWarmRequest(request),
    });

    return apiJsonResponse(data, { sMaxAge: 1800 }, { headers: { "X-Cache": status }, request });
  } catch (error) {
    return handleGithubApiRouteError(error, request);
  }
}
