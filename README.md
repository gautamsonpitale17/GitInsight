# GitInsight

A full-stack GitHub developer analytics dashboard built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Upstash Redis**.

Enter any public GitHub username to explore multi-year contribution calendars, commit frequency patterns, streak timelines, repository rankings, language breakdowns, developer insights, and side-by-side profile comparisons — with no login required.

---

## Key Features

- **Official Multi-Year Contribution Heatmap**: Interactive GraphQL contribution calendar (`Last year` + individual years), keyboard arrow navigation, clamped hover/focus tooltips, and day push drill-down.
- **Commit Rhythm & Streak Analytics**: Commit frequency by weekday (Recharts) and UTC hour (interactive SVG heatmap), 90-day streak timeline, and 26-week consistency grading (`S`–`D`).
- **Repositories & Languages**: Ranked public repositories with client-side language filtering & sorting (`Top ranked`, `Most stars`, `Most forks`, `Recently updated`) plus a proportional Linguist-colored language breakdown bar.
- **Developer Insights & Profile Completeness**: Peak coding window detection, collaboration style classification (`Maintainer`, `Collaborator`, `Explorer`, `Solo Builder`), portfolio diversity scoring, GitHub population percentiles, and actionable profile completeness tips.
- **Side-by-Side Comparison (`/compare`)**: Compare two GitHub developers across followers, repositories, stars, streaks, consistency scores, and languages.
- **Resilient Caching & Rate-Limit Handling**: Upstash Redis batch `mget`, stale-while-revalidate refreshes via Next.js `after()`, in-flight request deduplication, cache warming, and graceful rate-limit countdowns (with automatic in-memory fallback for local dev).
- **Dynamic Open Graph Previews (`/og/[username]`)**: Server-rendered `1200×630` social preview cards via `next/og`.
- **Accessibility & Power-User UX**: Dark/light theme toggle, keyboard shortcuts (`?`, `/`, `g h`, `r`, `d`, `e`), visible toolbar controls, reduced-motion support, and print stylesheet.

---

## System Architecture

```mermaid
flowchart TD
  subgraph Client["Browser / Next.js Client"]
    Pages["App Routes (/, /username, /compare, /about)"]
    UI["Streaming Suspense + SmartErrorBoundary"]
    Viz["Custom SVG Heatmaps + Recharts Bar/Timeline Charts"]
    Pages --> UI --> Viz
  end

  subgraph Server["Next.js 16 App Router Server"]
    Dedup["React.cache() Request Dedup (dashboard-fetch.ts)"]
    Analytics["Analytics Engine (analytics.ts, analytics-metrics.ts)"]
    Services["GitHub Service Layer (github-services.ts, contributions.ts)"]
    API["API & Media Routes (/api/github/*, /api/export, /api/cache/*, /api/health, /api/vitals, /og)"]

    Dedup --> Analytics --> Services
    API --> Services
  end

  subgraph Cache["Caching & Resilience (cache.ts)"]
    Redis["Upstash Redis REST (mget, setex, rate-limit state)"]
    MemFallback["In-Memory LRU Fallback (500 entries when Redis unset)"]
    SWR["Stale-While-Revalidate via Next.js after() + In-Flight Dedup"]

    Services --> SWR
    SWR --> Redis
    SWR -.-> MemFallback
  end

  subgraph GitHub["Upstream GitHub APIs (github-fetch.ts)"]
    GraphQL["GitHub GraphQL API (Multi-Year Calendars)"]
    REST["GitHub REST API (Profile, Repos, Languages, Events, Stars)"]
  end

  Client -->|"RSC Stream / JSON"| Server
  SWR -->|"Cache Miss or Background Refresh"| GitHub
```

### Caching & Stale-While-Revalidate Flow

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant RSC as App Router + React.cache()
  participant R as Upstash Redis / Memory LRU
  participant GH as GitHub REST & GraphQL

  B->>RSC: Request /[username]
  RSC->>R: Batch mget dashboard cache keys
  alt Fresh cache hit
    R-->>RSC: Cached payload
    RSC-->>B: Stream HTML immediately
  else Stale cache hit
    R-->>RSC: Stale payload
    RSC-->>B: Stream stale HTML immediately
    RSC--)GH: after() background refresh (in-flight deduped)
    GH-->>R: Write updated payload via setex
  else Cache miss
    RSC->>GH: Deduplicated fetch with timeout guard
    alt Upstream rate limited
      GH-->>RSC: 403/429 + reset timestamp
      RSC-->>B: Graceful fallback + retry countdown
    else Success
      GH-->>RSC: Fresh GitHub metrics
      RSC--)R: Cache payload + TTL
      RSC-->>B: Stream rendered sections
    end
  end
```

---

## Tech Stack

- **Framework**: Next.js 16, React 19, TypeScript 5
- **Styling**: Tailwind CSS v4, custom GitHub-inspired CSS design tokens
- **Caching & Telemetry**: Upstash Redis (`@upstash/redis`), Web Vitals (`/api/vitals`)
- **Charts & Icons**: Recharts, Custom SVG, Lucide React
- **Testing & Quality**: Node native test runner (`node:test`), Playwright, `axe-core`, ESLint 9, GitHub Actions CI

---

## Local Setup

1. **Install dependencies**

```bash
npm install
```

2. **Configure environment variables**

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
|---|---|---|
| `GITHUB_TOKEN` | Recommended | GitHub Personal Access Token (enables GraphQL contribution calendars & 5,000 req/hr limit) |
| `UPSTASH_REDIS_REST_URL` | Optional | Upstash Redis REST URL (falls back to in-memory LRU cache locally if unset) |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Upstash Redis REST token |
| `NEXT_PUBLIC_APP_URL` | Optional | Canonical origin (defaults to `http://localhost:3000` or `VERCEL_URL`) |
| `NEXT_PUBLIC_PORTFOLIO_GITHUB_USERNAME` | Optional | Default GitHub account for homepage heatmap (`torvalds` fallback) |
| `CACHE_SECRET` | Optional | Secret header (`X-Invalidate-Secret` / `X-Cache-Secret`) for cache admin endpoints |

3. **Run the development server**

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run test:unit` | Run unit tests (`tests/unit/*.test.ts`) |
| `npm run test:e2e` | Run Playwright E2E + `axe-core` accessibility tests |
| `npm run validate:viewports` | Run multi-viewport layout & contrast audit |
| `npm run build:analyze` | Inspect client/server bundle sizes |

---

## Deployment (Vercel)

1. Push the repository to GitHub.
2. Import the project in **Vercel** and add `GITHUB_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `NEXT_PUBLIC_APP_URL`, and `CACHE_SECRET` under **Environment Variables**.
3. Deploy — `/api/health` confirms runtime and cache backend status.


