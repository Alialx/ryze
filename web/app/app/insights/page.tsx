import { Suspense } from "react";

import { ActionItemProgress } from "@/components/insights/ActionItemProgress";
import { RecurringTopics } from "@/components/insights/RecurringTopics";
import { ReviewQueue } from "@/components/insights/ReviewQueue";
import { PageHeader } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

export default function InsightsPage() {
  return (
    <>
      <PageHeader title="Insights" description="Review AI suggestions and see what keeps coming up" />
      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_360px]">
        <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
          <ReviewQueue />
        </Suspense>
        <div className="flex flex-col gap-4 lg:gap-6">
          <RecurringTopics />
          <ActionItemProgress />
        </div>
      </div>
    </>
  );
}
