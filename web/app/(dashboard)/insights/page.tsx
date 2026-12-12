import { Card, PageHeader, Placeholder } from "@/components/Placeholder";

export default function InsightsPage() {
  return (
    <>
      <PageHeader title="Insights" description="Review AI suggestions and see what keeps coming up" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card>
          <h2 className="mb-4 text-lg">Review queue</h2>
          <Placeholder label="Suggested cards" description="AI insight cards waiting for a coach to approve" className="min-h-96" />
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="mb-4 text-lg">Recurring topics</h2>
            <Placeholder label="Recurring topics" description="Topics that come up most often" />
          </Card>
          <Card>
            <h2 className="mb-4 text-lg">Action item progress</h2>
            <Placeholder label="Progress per player" description="Done and open action items for each player" />
          </Card>
        </div>
      </div>
    </>
  );
}
