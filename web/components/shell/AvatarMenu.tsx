"use client";

import { Menu } from "@base-ui/react/menu";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Check, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";

import { useMe } from "@/lib/api";
import { setActiveRole, signOut, useActiveRole } from "@/lib/session";
import { cn } from "@/lib/utils";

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

/** The avatar: shows the active role, switches roles and signs out. */
export function AvatarMenu() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const active = useActiveRole();
  const player = me.data?.roles.find((r) => r.role === "player")?.player ?? null;
  const name = active === "player" && player ? player.ign : "Head coach";
  const other = me.data?.roles.find((r) => r.role !== active);

  function switchRole() {
    if (!other) return;
    setActiveRole(other.role);
    // Every query refetches with the new role, so the page shows what that role may see.
    void queryClient.resetQueries();
  }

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
              <p className="text-sm text-muted-foreground">{me.data?.team_name ?? "Your team"}</p>
            </div>
            <Menu.Separator className="mx-3 mb-1.5 h-px bg-separator" />
            <Menu.Group>
              <Menu.GroupLabel className="px-3 pt-1 pb-1 text-xs text-muted-foreground">Signed in as</Menu.GroupLabel>
              {me.data?.roles.map((role) => (
                <Menu.Item
                  key={role.role}
                  className={itemClass}
                  onClick={role.role === active ? undefined : switchRole}
                >
                  <ArrowLeftRight
                    className={cn("size-4 text-muted-foreground", role.role === active && "invisible")}
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  <span className="flex-1">
                    {role.role === "coach" ? "Coach" : `Player${role.player ? ` (${role.player.ign})` : ""}`}
                  </span>
                  {role.role === active && <Check className="size-4 text-purple" strokeWidth={2} aria-label="Active" />}
                </Menu.Item>
              ))}
            </Menu.Group>
            <Menu.Separator className="mx-3 my-1.5 h-px bg-separator" />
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
