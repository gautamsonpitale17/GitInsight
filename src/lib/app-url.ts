/** Canonical app origin for absolute URLs (OG images, metadata, API callbacks). */
export function getAppBaseUrl(): string {
  const fromEnv =
    process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv?.trim()) {
    return fromEnv.trim().replace(/\/$/, "");
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl}`;
  }

  return "http://localhost:3000";
}

/** Public host label shown on generated OG images. */
export const OG_EXPLORE_HOST = (() => {
  try {
    return new URL(getAppBaseUrl()).host;
  } catch {
    return "gitinsight.vercel.app";
  }
})();
