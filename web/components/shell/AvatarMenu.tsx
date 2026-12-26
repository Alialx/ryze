"use client";

import { Menu } from "@base-ui/react/menu";
import { Check, LogOut } from "lucide-react";
import { useState } from "react";

import { SignOutDialog } from "@/components/shell/SignOutDialog";
import { useMe } from "@/lib/api";
import { initials } from "@/lib/avatars";
import { INVITE_ROLES, ROLE_LABELS, type MemberRole } from "@/lib/roles";
import { switchView } from "@/lib/session";

const itemClass =
  "flex h-10 cursor-default items-center gap-3 rounded-[12px] px-3 text-sm outline-none select-none data-highlighted:bg-secondary";

const VIEWS: MemberRole[] = ["head_coach", ...INVITE_ROLES];

/**
 * The avatar: shows who is signed in, their role and team, and signs out. The role comes from the team;
 * a head coach can also look at the app as any other role.
 */
export function AvatarMenu() {
  const [signingOut, setSigningOut] = useState(false);
  const me = useMe();
  const name = me.data?.display_name ?? "You";

  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label={`Account: ${name}`}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground transition-transform duration-200 ease-glide active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          {me.data ? initials(name) : null}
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
              {me.data?.can_view_as && (
                <>
                  <Menu.RadioGroup
                    aria-label="View as"
                    value={me.data.role}
                    onValueChange={(role: MemberRole) => switchView(role === "head_coach" ? null : role)}
                  >
                    <p aria-hidden className="px-3 pt-1 pb-1 text-xs text-muted-foreground">
                      View as
                    </p>
                    {VIEWS.map((role) => (
                      <Menu.RadioItem key={role} value={role} className={`${itemClass} justify-between`}>
                        {ROLE_LABELS[role]}
                        <Menu.RadioItemIndicator>
                          <Check className="size-4 text-purple" strokeWidth={2} aria-hidden />
                        </Menu.RadioItemIndicator>
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                  <Menu.Separator className="mx-3 my-1.5 h-px bg-separator" />
                </>
              )}
              <Menu.Item
                className={itemClass}
                onClick={() => setSigningOut(true)}
              >
                <LogOut className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                Sign out
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <SignOutDialog open={signingOut} onOpenChange={setSigningOut} />
    </>
  );
}
