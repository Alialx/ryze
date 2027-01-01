import { Suspense } from "react";

import { OpponentTitle } from "@/components/EntityTitle";
import { OpponentView } from "@/components/opponents/OpponentView";
import { PageHeader } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

type Params = Promise<{ id: string }>;

async function Title({ params }: { params: Params }) {
  const { id } = await params;
  return <OpponentTitle id={id} />;
}

async function View({ params }: { params: Params }) {
  const { id } = await params;
  return <OpponentView key={id} id={id} />;
}

export default function OpponentPage({ params }: PageProps<"/app/opponents/[id]">) {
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
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
        <View params={params} />
      </Suspense>
    </>
  );
}
