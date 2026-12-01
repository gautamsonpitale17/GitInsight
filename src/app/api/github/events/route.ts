import { apiErrorResponse, apiJsonResponse } from "@/lib/api-route";
import { isCacheWarmRequest } from "@/lib/cache";
import { handleGithubApiRouteError } from "@/lib/github-route";
import { getCachedUserEvents } from "@/lib/github-services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const EVENTS_PAGE_SIZE = 20;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get("username")?.trim();

    if (!username) {
      return apiErrorResponse({ error: "username query parameter is required" }, 400, { request });
    }

    const { data, status } = await getCachedUserEvents(username, {
      skipWrite: isCacheWarmRequest(request),
    });

    const pageParam = searchParams.get("page");
    const parsedPage = Number.parseInt(pageParam ?? "1", 10);
    const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const totalCount = data.activities.length;
    const start = (page - 1) * EVENTS_PAGE_SIZE;
    const activities = data.activities.slice(start, start + EVENTS_PAGE_SIZE);
    const hasMore = start + EVENTS_PAGE_SIZE < totalCount;

    return apiJsonResponse(
      {
        activities,
        events: data.events,
        totalCount,
        hasMore,
        page,
        commits_by_weekday: data.commits_by_weekday,
        commits_by_hour: data.commits_by_hour,
        commits_by_week: data.commits_by_week,
      },
      { sMaxAge: 180, staleWhileRevalidate: 1620 },
      { headers: { "X-Cache": status }, request },
    );
  } catch (error) {
    return handleGithubApiRouteError(error, request);
  }
}
