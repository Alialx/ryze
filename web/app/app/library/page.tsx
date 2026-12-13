import { FileText, Folder, Tags } from "lucide-react";
import Link from "next/link";

import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { APP_ROOT, LIBRARY_FOLDERS } from "@/lib/nav";

export default function LibraryPage() {
  return (
    <>
      <PageHeader title="Library" description="Every file the team has dropped in, by folder" />
      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_320px]">
        <div className="grid grid-cols-2 gap-4 self-start md:grid-cols-3 lg:gap-6">
          {LIBRARY_FOLDERS.map((folder) => (
            <Link
              key={folder.slug}
              href={`${APP_ROOT}/library/${folder.slug}`}
              className="group rounded-card transition-transform duration-300 ease-glide active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none motion-reduce:transform-none"
            >
              <Card className="flex h-full flex-col gap-8 transition-colors duration-300 group-hover:border-purple-soft">
                <span className="flex size-10 items-center justify-center rounded-[12px] bg-purple-tint text-purple">
                  <Folder className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <p className="font-heading text-lg">{folder.label}</p>
              </Card>
            </Link>
          ))}
        </div>
        <Card title="Info">
          <div className="flex flex-col gap-4">
            <Placeholder icon={Tags} label="Tags" description="Players, opponents and topics in this library" />
            <Placeholder icon={FileText} label="Linked files" description="Recent files and the events they belong to" />
          </div>
        </Card>
      </div>
    </>
  );
}
