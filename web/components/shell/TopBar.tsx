import { Bell } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { AskPill } from "@/components/shell/AskPill";
import { AvatarMenu } from "@/components/shell/AvatarMenu";
import { Button } from "@/components/ui/button";
import { APP_ROOT } from "@/lib/nav";

/**
 * Part of the page, not a separate bar: same background, no border.
 * Phones put the Ask Ryze pill on its own row under the logo and actions.
 */
export function TopBar() {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-3 py-4 md:grid md:grid-cols-[1fr_minmax(0,560px)_1fr] md:gap-6 md:py-6">
      <Link
        href={APP_ROOT}
        aria-label="Ryze home"
        className="shrink-0 justify-self-start rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <Image src="/brand/ryze-horizontal.svg" alt="" width={91} height={28} className="h-7 w-auto" loading="eager" unoptimized />
      </Link>
      <div className="order-last w-full md:order-none">
        <AskPill />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 justify-self-end md:ml-0">
        <Button variant="ghost" size="icon-lg" aria-label="Notifications">
          <Bell className="size-[18px]" strokeWidth={1.75} />
        </Button>
        <AvatarMenu />
      </div>
    </header>
  );
}
