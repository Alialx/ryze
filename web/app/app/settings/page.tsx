import { AudioLines, BookA, CalendarDays, MessagesSquare } from "lucide-react";

import { GroupedList, GroupedRow } from "@/components/GroupedList";
import { Card, PageHeader } from "@/components/Placeholder";
import { MembersSection } from "@/components/settings/MembersSection";
import { StorageUsage } from "@/components/StorageUsage";

// The controls behind these rows come in Step 10.
export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Settings" description="Members, glossary, speech-to-text, integrations and storage" />
      <div className="flex flex-col gap-8">
        <MembersSection />
        <GroupedList title="Transcripts">
          <GroupedRow icon={BookA} label="Glossary" description="Esports terms and aliases that correct transcripts" detail="Coming soon" />
          <GroupedRow icon={AudioLines} label="Speech-to-text" description="Local Parakeet or Deepgram" detail="Coming soon" />
        </GroupedList>
        <GroupedList title="Integrations">
          <GroupedRow icon={CalendarDays} label="Google Calendar" description="Fills Up next and links uploads to events" detail="Coming soon" />
          <GroupedRow icon={MessagesSquare} label="Discord" description="Shares insight cards through a webhook" detail="Coming soon" />
        </GroupedList>
        <section className="flex flex-col gap-2">
          <h2 className="px-5 font-sans text-sm font-medium tracking-normal text-muted-foreground">Storage</h2>
          <Card>
            <StorageUsage />
          </Card>
        </section>
      </div>
    </div>
  );
}
