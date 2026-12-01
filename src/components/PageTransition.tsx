"use client";

import type { ReactNode } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/utils";

type PageTransitionProps = {
  children: ReactNode;
};

/**
 * Lightweight route wrapper that preserves React Server Component streaming
 * without artificial exit timers or storing children in state.
 */
export function PageTransition({ children }: PageTransitionProps) {
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <div
      className={cn(
        "page-transition page-transition-visible flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
        prefersReducedMotion && "page-transition-reduced",
      )}
    >
      {children}
    </div>
  );
}
