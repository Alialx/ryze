import { Folder } from "lucide-react";
import Link from "next/link";

import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { LIBRARY_FOLDERS } from "@/lib/nav";

export default function LibraryPage() {
  return (
    <>
      <PageHeader title="Library" description="Every file the team has dropped in, by folder" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {LIBRARY_FOLDERS.map((folder) => (
            <Link key={folder.slug} href={`/library/${folder.slug}`} className="group">
              <Card className="flex h-full flex-col gap-6 transition-colors group-hover:border-foreground/15">
                <Folder className="size-5 text-muted-foreground" strokeWidth={1.75} />
                <div>
                  <p className="font-heading text-lg">{folder.label}</p>
                  <p className="text-sm text-muted-foreground">File count and last update</p>
                </div>
              </Card>
            </Link>
          ))}
        </div>
        <Card>
          <h2 className="mb-4 text-lg">Info</h2>
          <div className="flex flex-col gap-4">
            <Placeholder label="Tags" description="Players, opponents and topics in this library" />
            <Placeholder label="Linked files" description="Recent files and the events they belong to" />
          </div>
        </Card>
      </div>
    </>
  );
}
