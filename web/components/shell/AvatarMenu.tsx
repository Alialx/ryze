"use client";

import { Menu } from "@base-ui/react/menu";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";

import { useMe } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/roles";
import { signOut } from "@/lib/session";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const itemClass =
  "flex h-10 cursor-default items-center gap-3 rounded-[12px] px-3 text-sm outline-none select-none data-highlighted:bg-secondary";

/** The avatar: shows who is signed in, their role and team, and signs out. The role comes from the team. */
export function AvatarMenu() {
  const router = useRouter();
  const me = useMe();
  const name = me.data?.display_name ?? "You";

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Account: ${name}`}
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground transition-transform duration-200 ease-glide active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        {initials(name)}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
          <Menu.Popup className="w-64 origin-(--transform-origin) rounded-[20px] border border-separator bg-popover p-1.5 text-popover-foreground shadow-card transition-[transform,opacity] duration-200 ease-glide data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="px-3 pt-2 pb-3">
              <p className="font-medium">{name}</p>
              <p className="text-sm text-muted-foreground">
                {me.data ? `${ROLE_LABELS[me.data.role]} · ${me.data.team.name}` : "Your team"}
              </p>
            </div>
            <Menu.Separator className="mx-3 mb-1.5 h-px bg-separator" />
            <Menu.Item
              className={itemClass}
              onClick={async () => {
                await signOut();
                router.replace("/");
              }}
            >
              <LogOut className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
              Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
