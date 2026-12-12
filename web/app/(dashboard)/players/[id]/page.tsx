import { Suspense } from "react";

import { PlayerTitle } from "@/components/EntityTitle";
import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

async function Title({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlayerTitle id={id} />;
}

export default function PlayerPage({ params }: PageProps<"/players/[id]">) {
  return (
    <>
      <PageHeader
        title={
          <Suspense fallback={<Skeleton className="h-9 w-48 rounded-full" />}>
            <Title params={params} />
          </Suspense>
        }
        description="Everything the staff has noted about this player"
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card>
          <h2 className="mb-4 text-lg">Insights</h2>
          <Placeholder label="Insight cards" description="Insights tagged to this player" className="min-h-80" />
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="mb-4 text-lg">Action items</h2>
            <Placeholder label="Action items" description="Open and done items for this player" />
          </Card>
          <Card>
            <h2 className="mb-4 text-lg">1:1 prep</h2>
            <Placeholder label="1:1 prep view" description="Talking points for the next 1:1" />
          </Card>
        </div>
      </div>
    </>
  );
}
