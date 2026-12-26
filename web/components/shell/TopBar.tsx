"use client";

import { Bell } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { AskPill } from "@/components/shell/AskPill";
import { AvatarMenu } from "@/components/shell/AvatarMenu";
import { Button } from "@/components/ui/button";
import { APP_ROOT } from "@/lib/nav";
import { cn } from "@/lib/utils";

/**
 * Part of the page, not a separate bar: same background, no border.
 * Home has its Ask Ryze pill in the right column, so its header is only the logo and actions.
 * Elsewhere, phones put the pill on its own row under the logo and actions.
 */
export function TopBar() {
  // Dynamic routes only know their path in the browser; until then, show the pill as most pages do.
  return (
    <Suspense fallback={<Header showPill />}>
      <HeaderForPath />
    </Suspense>
  );
}

function HeaderForPath() {
  return <Header showPill={usePathname() !== APP_ROOT} />;
}

function Header({ showPill }: { showPill: boolean }) {
  return (
    <header
      data-shell
      // Home hides the page's scrollbar; see globals.css
      data-home={!showPill || undefined}
      className={cn(
        "sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-3 py-4 md:py-6 frosted",
        showPill && "md:grid md:grid-cols-[1fr_minmax(0,560px)_1fr] md:gap-6",
      )}
    >
      <Link
        href={APP_ROOT}
        aria-label="Ryze home"
        className="shrink-0 justify-self-start rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <Image src="/brand/ryze-horizontal.svg" alt="" width={91} height={28} className="h-7 w-auto" loading="eager" unoptimized />
      </Link>
      {showPill && (
        <div className="order-last w-full md:order-none">
          <AskPill />
        </div>
      )}
      <div className={cn("ml-auto flex shrink-0 items-center gap-2 justify-self-end", showPill && "md:ml-0")}>
        <Button variant="ghost" size="icon-lg" aria-label="Notifications">
          <Bell className="size-[18px]" strokeWidth={1.75} />
        </Button>
        <AvatarMenu />
      </div>
    </header>
  );
}
