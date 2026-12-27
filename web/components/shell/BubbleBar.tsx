"use client";

import { Popover } from "@base-ui/react/popover";
import {
  FileDiff,
  House,
  Library,
  Lightbulb,
  LogOut,
  PenTool,
  Settings,
  Swords,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, useSyncExternalStore } from "react";

import { RoleIcon } from "@/components/RoleIcon";
import { SignOutDialog } from "@/components/shell/SignOutDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOpponents, usePlayers } from "@/lib/api";
import { APP_ROOT, isActivePath, PATCHES_PATH } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

// Below 768px the bar lies along the bottom, so tooltips and popovers open upwards.
const WIDE_QUERY = "(min-width: 768px)";

function useIsWide() {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(WIDE_QUERY);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

function buttonClass(active: boolean) {
  return cn(
    // Slightly smaller on phones, so all the buttons fit across the screen
    "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ease-glide max-[359px]:size-8 md:size-10",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none",
    active
      ? "bg-purple text-white"
      : "text-foreground hover:bg-brain-light hover:text-purple-strong data-popup-open:bg-brain-light data-popup-open:text-purple-strong",
  );
}

function BarTooltip({ label, wide, children }: { label: string; wide: boolean; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={wide ? "right" : "top"} sideOffset={12}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function BarLink({
  href,
  icon: Icon,
  label,
  pathname,
  wide,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  pathname: string | null;
  wide: boolean;
}) {
  const active = isActivePath(pathname, href);
  return (
    <BarTooltip label={label} wide={wide}>
      <Link href={href} aria-label={label} aria-current={active ? "page" : undefined} className={buttonClass(active)}>
        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
      </Link>
    </BarTooltip>
  );
}

interface ListItem {
  id: string;
  label: string;
  href: string;
  icon?: React.ReactNode;
}

/** Players and Opponents: a small list beside the bar, with a link to see them all. */
function BarList({
  icon: Icon,
  label,
  basePath,
  viewAllHref,
  items,
  isLoading,
  isError,
  pathname,
  wide,
}: {
  icon: LucideIcon;
  label: string;
  basePath: string;
  viewAllHref: string;
  items: ListItem[] | undefined;
  isLoading: boolean;
  isError: boolean;
  pathname: string | null;
  wide: boolean;
}) {
  const [open, setOpen] = useState(false);
  const active = pathname?.startsWith(`${basePath}/`) ?? false;
  const close = () => setOpen(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <BarTooltip label={label} wide={wide}>
        <Popover.Trigger aria-label={label} className={buttonClass(active)}>
          <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </Popover.Trigger>
      </BarTooltip>
      <Popover.Portal>
        <Popover.Positioner side={wide ? "right" : "top"} sideOffset={16} className="z-50">
          <Popover.Popup className="w-60 origin-(--transform-origin) rounded-[20px] border border-separator bg-popover p-2 text-popover-foreground shadow-card transition-[transform,opacity] duration-200 ease-glide data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Popover.Title className="px-3 pt-1.5 pb-2 text-sm font-medium text-muted-foreground">{label}</Popover.Title>
            <ul className="flex flex-col">
              {isLoading &&
                Array.from({ length: 3 }, (_, n) => (
                  <li key={n} className="px-3 py-2">
                    <Skeleton className="h-4 w-32 rounded-full" />
                  </li>
                ))}
              {isError && <li className="px-3 py-2 text-sm text-muted-foreground">Couldn&apos;t load {label.toLowerCase()}</li>}
              {items?.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No {label.toLowerCase()} yet</li>}
              {items?.map((item) => {
                const current = pathname === item.href;
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={close}
                      aria-current={current ? "page" : undefined}
                      className={cn(
                        "flex h-10 items-center gap-2.5 rounded-[12px] px-3 text-sm transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                        current && "bg-purple-tint font-medium",
                      )}
                    >
                      {item.icon}
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-1 border-t border-separator pt-1">
              <Link
                href={viewAllHref}
                onClick={close}
                className="flex h-10 items-center rounded-[12px] px-3 text-sm text-purple transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                View all
              </Link>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Bar({ pathname }: { pathname: string | null }) {
  const [signingOut, setSigningOut] = useState(false);
  const wide = useIsWide();
  const isCoach = useMemberRole().staffView;
  const players = usePlayers();
  const opponents = useOpponents();

  return (
    <nav
      data-shell
      aria-label="Main"
      className={cn(
        "fixed z-40 flex rounded-full border border-separator bg-card p-1.5 shadow-card md:gap-1 md:p-2",
        // Phones: a horizontal pill at the bottom. Wider: a vertical pill on the left.
        "bottom-4 left-1/2 -translate-x-1/2 flex-row",
        "md:top-1/2 md:bottom-auto md:left-4 md:translate-x-0 md:-translate-y-1/2 md:flex-col",
      )}
    >
      <div className="flex md:flex-col md:gap-1">
        <BarLink href={APP_ROOT} icon={House} label="Home" pathname={pathname} wide={wide} />
        <BarLink href={`${APP_ROOT}/library`} icon={Library} label="Library" pathname={pathname} wide={wide} />
        <BarList
          icon={Users}
          label="Players"
          basePath={`${APP_ROOT}/players`}
          viewAllHref={`${APP_ROOT}/library/players`}
          pathname={pathname}
          wide={wide}
          isLoading={players.isLoading}
          isError={players.isError}
          items={players.data?.map((p) => ({
            id: p.id,
            label: p.ign,
            href: `${APP_ROOT}/players/${p.id}`,
            icon: <RoleIcon role={p.role} className="size-5" />,
          }))}
        />
        <BarList
          icon={Swords}
          label="Opponents"
          basePath={`${APP_ROOT}/opponents`}
          viewAllHref={`${APP_ROOT}/library/opponents`}
          pathname={pathname}
          wide={wide}
          isLoading={opponents.isLoading}
          isError={opponents.isError}
          items={opponents.data?.map((o) => ({ id: o.id, label: o.name, href: `${APP_ROOT}/opponents/${o.id}` }))}
        />
        <BarLink href={`${APP_ROOT}/whiteboard`} icon={PenTool} label="Whiteboard" pathname={pathname} wide={wide} />
        <BarLink href={PATCHES_PATH} icon={FileDiff} label="Patch changes" pathname={pathname} wide={wide} />
        {/* Reviewing insights is for staff */}
        {isCoach && <BarLink href={`${APP_ROOT}/insights`} icon={Lightbulb} label="Insights" pathname={pathname} wide={wide} />}
      </div>

      <div className="ml-1 flex md:mt-6 md:ml-0 md:flex-col md:gap-1">
        {isCoach && <BarLink href={`${APP_ROOT}/settings`} icon={Settings} label="Settings" pathname={pathname} wide={wide} />}
        <BarTooltip label="Sign out" wide={wide}>
          <button
            type="button"
            aria-label="Sign out"
            className={buttonClass(false)}
            onClick={() => setSigningOut(true)}
          >
            <LogOut className="size-[18px]" strokeWidth={1.75} aria-hidden />
          </button>
        </BarTooltip>
        <SignOutDialog open={signingOut} onOpenChange={setSigningOut} />
      </div>
    </nav>
  );
}

function BarWithPathname() {
  return <Bar pathname={usePathname()} />;
}

/** The floating navigation pill. pathname is null while the URL streams in. */
export function BubbleBar() {
  return (
    <Suspense fallback={<Bar pathname={null} />}>
      <BarWithPathname />
    </Suspense>
  );
}
