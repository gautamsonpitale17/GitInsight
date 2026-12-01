"use client";

import { useRef, type ReactNode } from "react";
import { useInView } from "@/hooks/useInView";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/utils";

type BentoRevealProps = {
  children: ReactNode;
  className?: string;
};

/** Apple-weighted scroll-reveal fade-and-rise container. */
export function BentoReveal({ children, className }: BentoRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref);
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <div
      ref={ref}
      className={cn(
        !prefersReducedMotion && "apple-bento-reveal",
        (isInView || prefersReducedMotion) && "is-inview",
        className,
      )}
    >
      {children}
    </div>
  );
}
