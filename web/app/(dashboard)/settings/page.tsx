import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { StorageUsage } from "@/components/StorageUsage";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Glossary, speech-to-text, integrations and storage" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card className="xl:row-span-3">
          <h2 className="mb-4 text-lg">Glossary</h2>
          <Placeholder label="Glossary editor" description="Esports terms and their aliases, used to correct transcripts" className="min-h-80" />
        </Card>
        <Card>
          <h2 className="mb-4 text-lg">Speech-to-text</h2>
          <Placeholder label="Engine" description="Local Parakeet or Deepgram" />
        </Card>
        <Card>
          <h2 className="mb-4 text-lg">Integrations</h2>
          <div className="flex flex-col gap-4">
            <Placeholder label="Google Calendar" description="Connect to fill Up next and link uploads to events" className="min-h-20" />
            <Placeholder label="Discord" description="Webhook for sharing insight cards" className="min-h-20" />
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 text-lg">Storage</h2>
          <StorageUsage />
        </Card>
      </div>
    </>
  );
}
