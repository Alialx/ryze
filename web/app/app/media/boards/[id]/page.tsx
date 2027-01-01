import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { BoardEditor } from "@/components/media/BoardEditor";

export default function BoardPage({ params }: PageProps<"/app/media/boards/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="aspect-video rounded-card" />}>
      <BoardEditor params={params} />
    </Suspense>
  );
}
