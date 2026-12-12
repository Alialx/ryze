"use client";

import {
  ChevronRight,
  Clapperboard,
  House,
  Library,
  Lightbulb,
  Settings,
  Swords,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpponents, usePlayers } from "@/lib/api";
import { VOD_FOLDER } from "@/lib/nav";
import { cn } from "@/lib/utils";

function isActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  href,
  icon: Icon,
  label,
  pathname,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  pathname: string | null;
}) {
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-full px-4 text-sm transition-colors",
        active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-accent",
      )}
    >
      <Icon className="size-[18px]" strokeWidth={1.75} />
      {label}
    </Link>
  );
}

interface GroupItem {
  id: string;
  label: string;
  href: string;
}

function NavGroup({
  icon: Icon,
  label,
  items,
  isLoading,
  isError,
  basePath,
  pathname,
}: {
  icon: LucideIcon;
  label: string;
  items: GroupItem[] | undefined;
  isLoading: boolean;
  isError: boolean;
  basePath: string;
  pathname: string | null;
}) {
  const groupActive = pathname?.startsWith(`${basePath}/`) ?? false;

  return (
    <Collapsible defaultOpen={groupActive}>
      <CollapsibleTrigger
        className={cn(
          "group/trigger flex h-10 w-full items-center gap-3 rounded-full px-4 text-sm transition-colors hover:bg-accent",
          groupActive && "font-medium",
        )}
      >
        <Icon className="size-[18px]" strokeWidth={1.75} />
        <span className="flex-1 text-left">{label}</span>
        <ChevronRight
          className="size-4 text-muted-foreground transition-transform group-data-[panel-open]/trigger:rotate-90"
          strokeWidth={1.75}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-1 mb-2 ml-[26px] flex flex-col gap-0.5 border-l pl-3">
          {isLoading &&
            Array.from({ length: 3 }, (_, n) => <Skeleton key={n} className="my-1.5 h-4 w-28 rounded-full" />)}
          {isError && <p className="py-1.5 text-xs text-muted-foreground">Couldn&apos;t load {label.toLowerCase()}</p>}
          {items?.length === 0 && <p className="py-1.5 text-xs text-muted-foreground">No {label.toLowerCase()} yet</p>}
          {items?.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm transition-colors",
                  active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** pathname is null while the URL streams in, so nothing is highlighted yet. */
function SidebarContent({ pathname }: { pathname: string | null }) {
  const players = usePlayers();
  const opponents = useOpponents();

  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col gap-6 px-4 py-6">
      <Link href="/" className="flex items-center gap-2 px-4">
        <span className="size-2.5 rounded-full bg-live" aria-hidden />
        <span className="font-heading text-xl font-medium tracking-tight">Ryze</span>
      </Link>

      <nav aria-label="Main" className="flex flex-col gap-1">
        <NavLink href="/" icon={House} label="Home" pathname={pathname} />
        <NavLink href="/library" icon={Library} label="Library" pathname={pathname} />
        <NavLink href={`/library/${VOD_FOLDER.slug}`} icon={Clapperboard} label="VODs" pathname={pathname} />
        <NavGroup
          icon={Users}
          label="Players"
          basePath="/players"
          pathname={pathname}
          isLoading={players.isLoading}
          isError={players.isError}
          items={players.data?.map((p) => ({ id: p.id, label: p.ign, href: `/players/${p.id}` }))}
        />
        <NavGroup
          icon={Swords}
          label="Opponents"
          basePath="/opponents"
          pathname={pathname}
          isLoading={opponents.isLoading}
          isError={opponents.isError}
          items={opponents.data?.map((o) => ({ id: o.id, label: o.name, href: `/opponents/${o.id}` }))}
        />
        <NavLink href="/insights" icon={Lightbulb} label="Insights" pathname={pathname} />
        <NavLink href="/settings" icon={Settings} label="Settings" pathname={pathname} />
      </nav>
    </aside>
  );
}

function SidebarWithPathname() {
  return <SidebarContent pathname={usePathname()} />;
}

export function Sidebar() {
  return (
    <Suspense fallback={<SidebarContent pathname={null} />}>
      <SidebarWithPathname />
    </Suspense>
  );
}
