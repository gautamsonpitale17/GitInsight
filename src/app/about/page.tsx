import type { Metadata } from "next";
import Link from "next/link";
import { BentoReveal } from "@/components/ui/BentoReveal";
import { Card } from "@/components/ui/Card";
import { ghLink } from "@/lib/interactive-classes";

export const metadata: Metadata = {
  title: "About",
  description:
    "How GitInsight fetches, caches, and analyzes public GitHub profile activity.",
};

export default function AboutPage() {
  return (
    <div className="app-page-scroll w-full max-w-none">
      <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
        <article className="space-y-8">
        <header className="space-y-3">
          <h1 className="text-3xl font-semibold tracking-[-0.02em] text-gh-gray-7 sm:text-4xl">
            About GitInsight
          </h1>
          <p className="text-readable text-base leading-relaxed text-gh-gray-5">
            GitInsight transforms public GitHub activity into fast, accessible analytics, including
            multi-year contribution heatmaps, commit rhythms, streaks, language breakdowns,
            and side-by-side developer comparisons.
          </p>
        </header>

        <div className="grid gap-6 sm:grid-cols-2">
          <BentoReveal>
            <Card interactive padding="lg" className="h-full space-y-2.5">
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7">
                Architecture &amp; Caching
              </h2>
              <p className="text-sm leading-relaxed text-gh-gray-5">
                Built with Next.js 16 App Router, React 19 streaming{" "}
                <code className="rounded-md bg-gh-gray-0 px-1.5 py-0.5">Suspense</code> boundaries,
                and Upstash Redis. Batch <code className="rounded-md bg-gh-gray-0 px-1.5 py-0.5">mget</code>{" "}
                reads, in-flight request deduplication, and stale-while-revalidate refreshes
                via <code className="rounded-md bg-gh-gray-0 px-1.5 py-0.5">after()</code> keep
                dashboards fast while respecting GitHub API limits.
              </p>
            </Card>
          </BentoReveal>

          <BentoReveal>
            <Card interactive padding="lg" className="h-full space-y-2.5">
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7">
                Metrics Methodology
              </h2>
              <p className="text-sm leading-relaxed text-gh-gray-5">
                Contribution heatmaps and streaks use GitHub&apos;s GraphQL calendar when a token
                is configured, falling back to public REST events. Top repositories combine
                stars (50%), forks (30%), and push recency (20%), while consistency grades
                score the past 26 weeks of activity.
              </p>
            </Card>
          </BentoReveal>

          <BentoReveal>
            <Card interactive padding="lg" className="h-full space-y-2.5">
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7">
                Accessibility &amp; Shortcuts
              </h2>
              <p className="text-sm leading-relaxed text-gh-gray-5">
                Charts include keyboard navigation, ARIA labels, reduced-motion support, and
                clamped tooltips. Press <kbd className="rounded-md border border-[var(--color-border-default)] px-1.5 py-0.5">?</kbd>{" "}
                on any dashboard to open shortcuts, <kbd className="rounded-md border border-[var(--color-border-default)] px-1.5 py-0.5">d</kbd>{" "}
                for theme, or <kbd className="rounded-md border border-[var(--color-border-default)] px-1.5 py-0.5">e</kbd>{" "}
                to export JSON.
              </p>
            </Card>
          </BentoReveal>

          <BentoReveal>
            <Card interactive padding="lg" className="h-full space-y-2.5">
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7">
                Privacy &amp; Public Data
              </h2>
              <p className="text-sm leading-relaxed text-gh-gray-5">
                No login or OAuth token is required from visitors. GitInsight only reads
                publicly available GitHub profile, repository, and event metadata, and stores
                recent username lookups locally in your browser.
              </p>
            </Card>
          </BentoReveal>
        </div>

        <p className="text-sm text-gh-gray-5">
          Ready to explore?{" "}
          <Link href="/" className={ghLink}>
            Search a GitHub username
          </Link>{" "}
          or{" "}
          <Link href="/compare" className={ghLink}>
            compare two profiles side by side
          </Link>
          .
        </p>
      </article>
      </div>
    </div>
  );
}
