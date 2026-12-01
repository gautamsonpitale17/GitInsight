import "server-only";

import { cache as reactCache } from "react";
import { cache, CacheKeys } from "@/lib/cache";
import { fetchGitHubGraphQL } from "@/lib/github-graphql";
import {
  formatProfileLinkLabel,
  type ProfileSocialLink,
} from "@/lib/profile-display";

type SocialAccountsResponse = {
  user: {
    socialAccounts: {
      nodes: Array<{
        displayLabel: string | null;
        url: string;
      }>;
    } | null;
  } | null;
};

const SOCIAL_ACCOUNTS_QUERY = `
  query ProfileSocialAccounts($login: String!) {
    user(login: $login) {
      socialAccounts(first: 12) {
        nodes {
          displayLabel
          url
        }
      }
    }
  }
`;

async function loadProfileSocialAccounts(login: string): Promise<ProfileSocialLink[]> {
  try {
    const { data } = await cache<ProfileSocialLink[]>(
      CacheKeys.social(login),
      async () => {
        const result = await fetchGitHubGraphQL<SocialAccountsResponse>(SOCIAL_ACCOUNTS_QUERY, {
          login,
        });
        const nodes = result.user?.socialAccounts?.nodes ?? [];

        return nodes
          .filter((node) => node.url?.trim())
          .map((node) => {
            const href = node.url.trim();
            const label = node.displayLabel?.trim() || formatProfileLinkLabel(href);
            return { href, label };
          });
      },
      600,
    );

    return data;
  } catch {
    return [];
  }
}

/** GitHub GraphQL social accounts (LinkedIn, etc.) for the profile sidebar. */
export const fetchProfileSocialAccounts = reactCache(loadProfileSocialAccounts);
