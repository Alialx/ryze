"use client";

import Image from "next/image";
import { useState } from "react";

import { cn } from "@/lib/utils";

/** A champion, item or ability picture. Its first letter shows when there is none or it doesn't load. */
export function GameIcon({ src, name, size, className }: { src: string | null; name: string; size: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-brain-light text-sm font-medium text-purple-strong",
        className,
      )}
    >
      {src && !broken ? (
        // Enlarged to crop out the dark frame painted into the artwork
        <Image src={src} alt="" width={size} height={size} className="size-full scale-[1.17] object-cover" onError={() => setBroken(true)} />
      ) : (
        name.charAt(0)
      )}
    </span>
  );
}
