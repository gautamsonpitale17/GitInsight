import { LanguagesBreakdown } from "@/components/dashboard/LanguagesBreakdown";
import { SectionMessage } from "@/components/dashboard/SectionMessage";
import { GridCell } from "@/components/dashboard/skeletons";
import { Section } from "@/components/ui/Section";
import { getDashboardLanguages } from "@/lib/dashboard-fetch";

type LanguagesSectionProps = {
  username: string;
  narrow?: boolean;
};

export async function LanguagesSection({ username, narrow = false }: LanguagesSectionProps) {
  const { languages, error } = await getDashboardLanguages(username);

  return (
    <GridCell narrow={narrow} className="min-w-0 overflow-hidden">
      <Section
        title="Languages"
        subtitle="Byte share across top public repositories"
        embedded
      >
        {error ? (
          <SectionMessage message={error} variant="error" />
        ) : (
          <LanguagesBreakdown languages={languages} compact={narrow} />
        )}
      </Section>
    </GridCell>
  );
}
