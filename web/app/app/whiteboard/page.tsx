import { Suspense } from "react";

import { PageHeader } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { WhiteboardHome } from "@/components/whiteboard/WhiteboardHome";

export default function WhiteboardPage() {
  return (
    <>
      <PageHeader title="Whiteboard" description="All your team's VODs, and blank boards to draw on together" />
      <Suspense fallback={<Skeleton className="h-64 rounded-card" />}>
        <WhiteboardHome />
      </Suspense>
    </>
  );
}
