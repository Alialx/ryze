import { Suspense } from "react";

import { PageHeader } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { MediaHome } from "@/components/media/MediaHome";

export default function MediaPage() {
  return (
    <>
      <PageHeader title="Media" description="Your team's VODs, boards, debrief audio and files" />
      <Suspense fallback={<Skeleton className="h-64 rounded-card" />}>
        <MediaHome />
      </Suspense>
    </>
  );
}
