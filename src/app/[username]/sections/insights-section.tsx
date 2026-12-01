import { DeveloperInsights } from "@/components/dashboard/DeveloperInsights";
import { GridCell } from "@/components/dashboard/skeletons";
import { Section } from "@/components/ui/Section";
import {
  detectCollaborationStyle,
  detectPeakActivityPeriod,
  rankUserMetrics,
  repoDiversityScore,
} from "@/lib/analytics";
import {
  getDashboardActivity,
  getDashboardProfile,
  getDashboardRepos,
} from "@/lib/dashboard-fetch";

type InsightsSectionProps = {
  username: string;
};

export async function InsightsSection({ username }: InsightsSectionProps) {
  const [{ profile }, { repos }, { activity }] = await Promise.all([
    getDashboardProfile(username),
    getDashboardRepos(username),
    getDashboardActivity(username),
  ]);

  const hourData = activity?.commitFrequency.byHour ?? [];
  const hasHourActivity = hourData.some((count) => count > 0);
  const peakPeriod = hasHourActivity ? detectPeakActivityPeriod(hourData) : null;
  const collabStyle = activity?.events ? detectCollaborationStyle(activity.events) : null;
  const diversity = repos ? repoDiversityScore(repos.repos) : null;
  const percentiles = profile && repos ? rankUserMetrics(profile, repos.repos) : null;

  return (
    <GridCell className="min-w-0 overflow-hidden">
      <Section
        title="Developer insights"
        subtitle="Derived from public repositories, commit timestamps, and event signals"
        embedded
        headerDivider={false}
      >
        <DeveloperInsights
          peakPeriod={peakPeriod}
          collabStyle={collabStyle}
          diversity={diversity}
          percentiles={percentiles}
        />
      </Section>
    </GridCell>
  );
}
