import { Files } from "lucide-react";
import { Suspense } from "react";

import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { folderLabel } from "@/lib/nav";

async function FolderTitle({ params }: { params: Promise<{ folder: string }> }) {
  const { folder } = await params;
  return <>{folderLabel(folder)}</>;
}

export default function FolderPage({ params }: PageProps<"/app/library/[folder]">) {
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
      <Card>
        <Placeholder
          icon={Files}
          label="Files"
          description="Files in this folder appear here, with filters for kind, player, opponent and topic"
          className="min-h-96"
        />
      </Card>
    </>
  );
}
