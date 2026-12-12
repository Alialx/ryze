import { Suspense } from "react";

import { OpponentTitle } from "@/components/EntityTitle";
import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

async function Title({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OpponentTitle id={id} />;
}

export default function OpponentPage({ params }: PageProps<"/opponents/[id]">) {
  return (
    <>
      <PageHeader
        title={
          <Suspense fallback={<Skeleton className="h-9 w-48 rounded-full" />}>
            <Title params={params} />
          </Suspense>
        }
        description="Everything the staff has saved about this opponent"
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card>
          <h2 className="mb-4 text-lg">Saved insights</h2>
          <Placeholder label="Insight cards" description="Notes, VOD moments and draft data about this opponent" className="min-h-80" />
        </Card>
        <Card>
          <h2 className="mb-4 text-lg">Prep brief</h2>
          <Placeholder label="Prep brief" description="A short summary to read before playing them" className="min-h-60" />
        </Card>
      </div>
    </>
  );
}
