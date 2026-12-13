import { ClipboardList, Lightbulb } from "lucide-react";
import { Suspense } from "react";

import { OpponentTitle } from "@/components/EntityTitle";
import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";

async function Title({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OpponentTitle id={id} />;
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
      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="Saved insights">
          <Placeholder
            icon={Lightbulb}
            label="Insights"
            description="Notes, VOD moments and draft data about this opponent appear here"
            className="min-h-96"
          />
        </Card>
        <Card title="Prep brief">
          <Placeholder icon={ClipboardList} label="Summary" description="What to read before playing them" className="min-h-60" />
        </Card>
      </div>
    </>
  );
}
