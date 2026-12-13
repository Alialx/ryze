"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { ACCESS_PATH } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** A slim bar that slides in once the hero has scrolled away. */
export function LandingNav() {
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    const hero = document.getElementById("hero");
    if (!hero) return;
    const observer = new IntersectionObserver(([entry]) => setIsShown(!entry.isIntersecting), {
      rootMargin: "-96px 0px 0px 0px",
    });
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  return (
    <header
      inert={!isShown}
      className={cn(
        "frosted fixed inset-x-0 top-0 z-40 border-b border-separator transition-[translate,opacity] duration-500 ease-glide motion-reduce:transition-none",
        isShown ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-12">
        <a
          href="#hero"
          aria-label="Back to top"
          className="rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          <Image src="/brand/ryze-horizontal.svg" alt="Ryze" width={98} height={30} className="h-7 w-auto" unoptimized />
        </a>
        <Link href={ACCESS_PATH} className={cn(buttonVariants(), "h-9 px-4")}>
          Try it now
        </Link>
      </div>
    </header>
  );
}
