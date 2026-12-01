"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { emitNavigationStart } from "@/lib/navigation-events";
import { readRecentSearches } from "@/lib/recent-searches";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import Loader2 from "lucide-react/dist/esm/icons/loader-2.mjs";
import Search from "lucide-react/dist/esm/icons/search.mjs";
import { SearchFieldSpinner } from "@/components/ui/SearchFieldSpinner";
import { ghBtnPrimary, ghBtnSecondary } from "@/lib/interactive-classes";

const EXAMPLE_USERNAMES = ["torvalds", "karpathy", "gautamsonpitale17"] as const;

const subscribeEmpty = () => () => {};

export function HomeSearchHero() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [debouncedUsername, setDebouncedUsername] = useState("");
  const [isPending, startTransition] = useTransition();
  const mounted = useSyncExternalStore(
    subscribeEmpty,
    () => true,
    () => false,
  );
  const recentSearches = useMemo(
    () => (mounted ? readRecentSearches() : []),
    [mounted],
  );
  const trimmedUsername = username.trim();
  const isValidating =
    trimmedUsername.length > 0 && trimmedUsername !== debouncedUsername;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedUsername(username.trim());
    }, 600);

    return () => clearTimeout(timer);
  }, [username]);

  useEffect(() => {
    if (!debouncedUsername) {
      return;
    }

    router.prefetch(`/${debouncedUsername}`);
  }, [debouncedUsername, router]);

  function navigateToUser(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    emitNavigationStart();
    startTransition(() => {
      router.push(`/${encodeURIComponent(trimmed)}`);
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigateToUser(username);
  }

  const recentOnly = recentSearches.filter(
    (name) => !EXAMPLE_USERNAMES.some((ex) => ex.toLowerCase() === name.toLowerCase()),
  );

  return (
    <section className="home-search-hero flex w-full flex-col items-center justify-center">
      <div className="w-full max-w-xl px-1 text-center sm:px-0">
        <h1 className="sr-only">GitInsight</h1>

        <form onSubmit={handleSubmit} className="no-print mx-auto w-full">
          <div className="flex flex-col gap-2 rounded-full border border-[var(--color-border-default)] bg-gh-surface p-1.5 shadow-lg focus-within:border-gh-blue focus-within:ring-2 focus-within:ring-gh-blue/25 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2 px-3 sm:px-4">
              {isValidating ? (
                <SearchFieldSpinner />
              ) : (
                <Search
                  className="h-4 w-4 shrink-0 text-gh-gray-4"
                  aria-hidden
                />
              )}
              <label htmlFor="github-username" className="sr-only">
                GitHub username
              </label>
              <input
                id="github-username"
                type="search"
                name="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="GitHub username"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 appearance-none bg-transparent py-2.5 text-sm text-gh-gray-7 placeholder:text-gh-gray-5 focus:outline-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
              />
            </div>
            <button
              type="submit"
              disabled={isPending}
              className={`${ghBtnPrimary} tap-target-mobile shrink-0 gap-2 rounded-full px-5 py-2.5 sm:mr-0.5 disabled:cursor-wait disabled:opacity-90`}
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  <span>Loading</span>
                </>
              ) : (
                "Explore"
              )}
            </button>
          </div>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span className="w-full text-xs text-gh-gray-5 sm:w-auto sm:pr-1">
            Try:
          </span>
          {EXAMPLE_USERNAMES.map((name) => (
            <Link
              key={name}
              href={`/${name}`}
              prefetch={true}
              onClick={(event) => {
                event.preventDefault();
                navigateToUser(name);
              }}
              className={`${ghBtnSecondary} tap-target-mobile rounded-full px-3 py-1 text-gh-gray-6 max-sm:px-4`}
            >
              {name}
            </Link>
          ))}
        </div>

        {recentOnly.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-gh-gray-4">Recent:</span>
            {recentOnly.map((name) => (
              <Link
                key={name}
                href={`/${encodeURIComponent(name)}`}
                onClick={(event) => {
                  event.preventDefault();
                  navigateToUser(name);
                }}
                className="rounded-full border border-gh-gray-2 bg-gh-gray-0 px-2.5 py-0.5 text-xs text-gh-gray-6 transition-colors hover:border-gh-gray-3 hover:text-gh-gray-7"
              >
                @{name}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
