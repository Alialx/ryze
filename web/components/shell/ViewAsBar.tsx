"use client";

import { Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/api";
import { switchView } from "@/lib/session";

/** Shown while a head coach looks at the app as another role, with the way back. */
export function ViewAsBar() {
  const me = useMe().data;
  if (!me?.view_as) return null;
  return (
    <div
      data-shell
      role="status"
      className="mx-auto mt-4 flex w-fit max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[20px] bg-purple-tint py-1.5 pr-1.5 pl-4 text-sm text-purple-strong"
    >
      <span className="flex items-center gap-2">
        <Eye className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        Viewing as {me.display_name}
      </span>
      <Button size="sm" className="h-8 px-3" onClick={() => switchView(null)}>
        Back to head coach
      </Button>
    </div>
  );
}
