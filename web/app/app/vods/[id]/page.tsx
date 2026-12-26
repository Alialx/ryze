import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { VodReview } from "@/components/vod/VodReview";

// The player and drawings work; the timeline, events and typed notes come in Step 7.
export default function VodReviewPage({ params }: PageProps<"/app/vods/[id]">) {
  return (
    <Suspense
      fallback={
        <Skeleton className="aspect-video rounded-card" />
      }
    >
      <VodReview params={params} />
    </Suspense>
  );
}
