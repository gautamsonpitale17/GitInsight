import { cn } from "@/lib/utils";

/** Apple-weighted 500ms transition for interactive controls and links */
export const ghInteractiveTransition =
  "transition-[background-color,color,border-color,transform,opacity] duration-500 [transition-timing-function:cubic-bezier(0.25,1,0.5,1)]";

export const ghBtn = "gh-btn";
export const ghBtnPrimary = "gh-btn gh-btn-primary";
export const ghBtnSecondary = "gh-btn gh-btn-secondary";
export const ghBtnDanger = "gh-btn gh-btn-danger";
export const ghBtnSubtle = "gh-btn gh-btn-subtle";
export const ghLink = "gh-link";

export const ghBtnPrimaryMd = cn(
  ghBtnPrimary,
  "tap-target-mobile rounded-full px-5 py-2.5 text-sm",
);

export const ghBtnSecondaryMd = cn(
  ghBtnSecondary,
  "tap-target-mobile rounded-full px-5 py-2.5 text-sm",
);

export const ghBtnSecondarySm = cn(
  ghBtnSecondary,
  "tap-target-mobile gap-1.5 rounded-full px-3 py-1.5 text-xs",
);

export const ghBtnSubtleSm = cn(
  ghBtnSubtle,
  "tap-target-mobile gap-1.5 rounded-full px-3 py-1.5 text-xs",
);

export const ghBtnSubtleIcon = cn(
  ghBtnSubtle,
  "tap-target-mobile inline-flex h-8 w-8 shrink-0 rounded-full p-0",
);
