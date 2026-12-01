import Code2 from "lucide-react/dist/esm/icons/code-2.mjs";
import { ChartEmptyState } from "@/components/ui/ChartEmptyState";
import { EMPTY_COPY, formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LanguageBreakdown } from "@/types/github";

type LanguagesBreakdownProps = {
  languages: LanguageBreakdown[];
  compact?: boolean;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatCount(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LanguagesBreakdown({ languages, compact = false }: LanguagesBreakdownProps) {
  if (languages.length === 0) {
    return (
      <ChartEmptyState
        icon={<Code2 strokeWidth={1.5} />}
        message={EMPTY_COPY.languages}
      />
    );
  }

  const barLanguages = languages.slice(0, compact ? 5 : 8);
  const maxPercent = Math.max(...barLanguages.map((lang) => lang.percent), 1);

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "grid items-end gap-2 sm:gap-3",
          compact ? "grid-cols-5" : "grid-cols-4 sm:grid-cols-8",
        )}
        role="img"
        aria-label={`Language breakdown: ${languages
          .map((lang) => `${lang.name} ${lang.percent}%`)
          .join(", ")}`}
      >
        {barLanguages.map((lang) => {
          const barHeight = Math.max(8, Math.round((lang.percent / maxPercent) * 100));
          return (
            <div
              key={lang.name}
              className="flex min-w-0 flex-col items-center gap-1.5"
              title={`${lang.name}: ${lang.percent}% (${formatBytes(lang.bytes)})`}
            >
              <span className="gh-stat-number text-[11px] font-medium text-gh-gray-6">
                {lang.percent}%
              </span>
              <div
                className={cn(
                  "flex w-full items-end overflow-hidden rounded-lg border border-[var(--color-border-default)] bg-gh-gray-0 p-1",
                  compact ? "h-20" : "h-28",
                )}
              >
                <div
                  className="w-full rounded-md transition-[height] duration-500 [transition-timing-function:cubic-bezier(0.25,1,0.5,1)]"
                  style={{
                    height: `${barHeight}%`,
                    background: `linear-gradient(180deg, ${lang.color} 0%, color-mix(in srgb, ${lang.color} 68%, transparent) 100%)`,
                  }}
                />
              </div>
              <span className="w-full truncate text-center text-[11px] font-medium text-gh-gray-5">
                {lang.name}
              </span>
            </div>
          );
        })}
      </div>

      <ul
        className={cn(
          "grid gap-2.5",
          compact ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-4",
        )}
        role="list"
      >
        {languages.map((lang) => (
          <li
            key={lang.name}
            className="apple-bento-card flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border-default)] bg-gh-gray-0 px-3.5 py-2.5 text-xs hover:border-[var(--color-border-muted)] hover:bg-[var(--color-canvas-subtle-active)]"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: lang.color }}
                aria-hidden
              />
              <span className="truncate font-medium text-gh-gray-7">{lang.name}</span>
            </span>
            <span className="gh-stat-number shrink-0 text-gh-gray-5">
              {lang.percent}% · {formatBytes(lang.bytes)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
