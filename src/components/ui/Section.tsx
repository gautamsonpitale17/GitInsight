import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

export type SectionProps = {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
  /** When true, omits outer card styles (for use inside DashboardGrid cells). */
  embedded?: boolean;
  /** When false, omits the horizontal rule under the section heading. */
  headerDivider?: boolean;
};

export function Section({
  title,
  subtitle,
  icon: Icon,
  children,
  className,
  action,
  embedded = false,
  headerDivider = true,
}: SectionProps) {
  const header = (
    <>
      <div
        className={cn(
          "flex items-start justify-between gap-4 pb-5",
          headerDivider && "border-b border-[var(--color-border-default)]",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            {Icon ? (
              <Icon className="h-4 w-4 shrink-0 text-gh-gray-5" aria-hidden />
            ) : null}
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-gh-gray-7 sm:text-xl">
              {title}
            </h2>
          </div>
          {subtitle ? (
            <p className="mt-1 text-xs leading-relaxed text-gh-gray-5 sm:text-sm">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 self-center">{action}</div> : null}
      </div>
      <div className={cn("section-card-body", headerDivider ? "pt-5" : "pt-1")}>
        {children}
      </div>
    </>
  );

  if (embedded) {
    return (
      <section className={cn("w-full min-w-0 bg-transparent p-0", className)}>
        {header}
      </section>
    );
  }

  return (
    <Card as="section" padding="lg" className={className}>
      {header}
    </Card>
  );
}

/** Subsection label inside a card. */
export function SectionSubheading({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h3
      className={cn(
        "section-in-card-title text-xs font-semibold uppercase tracking-wider text-gh-gray-5",
        className,
      )}
    >
      {children}
    </h3>
  );
}
