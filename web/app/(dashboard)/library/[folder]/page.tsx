import { Suspense } from "react";

import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { folderLabel } from "@/lib/nav";

async function FolderTitle({ params }: { params: Promise<{ folder: string }> }) {
  const { folder } = await params;
  return <>{folderLabel(folder)}</>;
}

export default function FolderPage({ params }: PageProps<"/library/[folder]">) {
  return (
    <>
      <PageHeader
        title={
          <Suspense fallback={<Skeleton className="h-9 w-40 rounded-full" />}>
            <FolderTitle params={params} />
          </Suspense>
        }
        description="Files in this folder and their processing status"
      />
      <Card className="flex flex-col gap-4">
        <Placeholder label="Filters" description="Kind, player, opponent and topic" className="min-h-20" />
        <Placeholder label="Source list" description="File name, kind, status and linked event" className="min-h-80" />
      </Card>
    </>
  );
}
