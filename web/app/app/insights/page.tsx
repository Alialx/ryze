import { ChartNoAxesColumn, Lightbulb, ListChecks } from "lucide-react";

import { Card, PageHeader, Placeholder } from "@/components/Placeholder";

export default function InsightsPage() {
  return (
    <>
      <PageHeader title="Insights" description="Review AI suggestions and see what keeps coming up" />
      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="Review queue">
          <Placeholder
            icon={Lightbulb}
            label="Suggestions"
            description="AI insight cards waiting for a coach to approve appear here"
            className="min-h-96"
          />
        </Card>
        <div className="flex flex-col gap-4 lg:gap-6">
          <Card title="Recurring topics">
            <Placeholder icon={ChartNoAxesColumn} label="Topics" description="What comes up most often" />
          </Card>
          <Card title="Action item progress">
            <Placeholder icon={ListChecks} label="Progress" description="Done and open items for each player" />
          </Card>
        </div>
      </div>
    </>
  );
}
