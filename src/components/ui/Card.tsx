import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type CardPadding = "sm" | "md" | "lg" | "none";

export type CardProps<T extends ElementType = "div"> = {
  children: ReactNode;
  className?: string;
  /** sm = 16px, md = 20-24px (default), lg = 24-32px */
  padding?: CardPadding;
  noBorder?: boolean;
  /** Tactile Apple scale lift and subtle surface shift on hover. */
  interactive?: boolean;
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "children" | "className">;

const paddingClass: Record<CardPadding, string> = {
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
  none: "",
};

export function Card<T extends ElementType = "div">({
  children,
  className,
  padding = "md",
  noBorder = false,
  interactive = false,
  as,
  ...rest
}: CardProps<T>) {
  const Component = as ?? "div";

  return (
    <Component
      {...rest}
      className={cn(
        "min-w-0 rounded-xl bg-[var(--gh-surface)]",
        !noBorder && "border border-[var(--color-border-default)]",
        interactive &&
          "apple-bento-card hover:border-[var(--color-border-muted)] hover:bg-[var(--color-canvas-subtle-active)]",
        paddingClass[padding],
        className,
      )}
    >
      {children}
    </Component>
  );
}
