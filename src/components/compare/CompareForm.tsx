"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import ArrowLeftRight from "lucide-react/dist/esm/icons/arrow-left-right.mjs";
import { ghBtnPrimaryMd, ghBtnSecondaryMd } from "@/lib/interactive-classes";

type CompareFormProps = {
  initialLeft: string;
  initialRight: string;
};

export function CompareForm({ initialLeft, initialRight }: CompareFormProps) {
  const router = useRouter();
  const [left, setLeft] = useState(initialLeft);
  const [right, setRight] = useState(initialRight);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const u1 = left.trim();
    const u2 = right.trim();
    if (!u1 || !u2) return;
    router.push(`/compare?u1=${encodeURIComponent(u1)}&u2=${encodeURIComponent(u2)}`);
  }

  function handleSwap() {
    setLeft(right);
    setRight(left);
    if (left.trim() && right.trim()) {
      router.push(
        `/compare?u1=${encodeURIComponent(right.trim())}&u2=${encodeURIComponent(left.trim())}`,
      );
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-xl border border-[var(--color-border-default)] bg-gh-surface p-5 sm:flex-row sm:items-end sm:p-6"
    >
      <div className="min-w-0 flex-1">
        <label htmlFor="compare-u1" className="mb-1.5 block text-xs font-semibold text-gh-gray-5">
          Developer A
        </label>
        <input
          id="compare-u1"
          type="text"
          value={left}
          onChange={(e) => setLeft(e.target.value)}
          placeholder="e.g. torvalds"
          spellCheck={false}
          className="w-full rounded-full border border-[var(--color-border-default)] bg-gh-gray-0 px-4 py-2 text-sm text-gh-gray-7"
        />
      </div>

      <button
        type="button"
        onClick={handleSwap}
        className={`${ghBtnSecondaryMd} shrink-0 self-center sm:self-end`}
        aria-label="Swap developers"
        title="Swap developers"
      >
        <ArrowLeftRight className="h-4 w-4" aria-hidden />
      </button>

      <div className="min-w-0 flex-1">
        <label htmlFor="compare-u2" className="mb-1.5 block text-xs font-semibold text-gh-gray-5">
          Developer B
        </label>
        <input
          id="compare-u2"
          type="text"
          value={right}
          onChange={(e) => setRight(e.target.value)}
          placeholder="e.g. karpathy"
          spellCheck={false}
          className="w-full rounded-full border border-[var(--color-border-default)] bg-gh-gray-0 px-4 py-2 text-sm text-gh-gray-7"
        />
      </div>

      <button type="submit" className={`${ghBtnPrimaryMd} shrink-0`}>
        Compare
      </button>
    </form>
  );
}
