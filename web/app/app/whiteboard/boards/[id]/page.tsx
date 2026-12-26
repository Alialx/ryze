import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { BoardEditor } from "@/components/whiteboard/BoardEditor";

export default function BoardPage({ params }: PageProps<"/app/whiteboard/boards/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="aspect-video rounded-card" />}>
      <BoardEditor params={params} />
    </Suspense>
  );
}
