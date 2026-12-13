import { Lightbulb, ListChecks, MessagesSquare } from "lucide-react";
import { Suspense } from "react";

import { PlayerTitle } from "@/components/EntityTitle";
import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

async function Title({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlayerTitle id={id} />;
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
      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="Insights">
          <Placeholder
            icon={Lightbulb}
            label="Insights"
            description="Insights tagged to this player appear here"
            className="min-h-96"
          />
        </Card>
        <div className="flex flex-col gap-4 lg:gap-6">
          <Card title="Action items">
            <Placeholder icon={ListChecks} label="To-dos" description="Open and done items for this player" />
          </Card>
          <Card title="1:1 prep">
            <Placeholder icon={MessagesSquare} label="Talking points" description="What to cover in the next 1:1" />
          </Card>
        </div>
      </div>
    </>
  );
}
