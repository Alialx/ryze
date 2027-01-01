import { Suspense } from "react";

import { DraftEditor } from "@/components/drafting/DraftEditor";
import { Skeleton } from "@/components/ui/skeleton";

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DraftEditor key={id} id={id} />;
}

export default function DraftPage({ params }: PageProps<"/app/drafting/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
      <Editor params={params} />
    </Suspense>
  );
}
