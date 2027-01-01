import { Suspense } from "react";

import { PlayerTitle } from "@/components/EntityTitle";
import { PlayerView } from "@/components/players/PlayerView";
import { PageHeader } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

type Params = Promise<{ id: string }>;

async function Title({ params }: { params: Params }) {
  const { id } = await params;
  return <PlayerTitle id={id} />;
}

async function View({ params }: { params: Params }) {
  const { id } = await params;
  return <PlayerView key={id} id={id} />;
}

export default function PlayerPage({ params }: PageProps<"/app/players/[id]">) {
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
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
        <View params={params} />
      </Suspense>
    </>
  );
}
