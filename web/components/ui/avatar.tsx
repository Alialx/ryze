import Image from "next/image";

import { initials } from "@/lib/avatars";
import { cn } from "@/lib/utils";

/**
 * A round picture, or initials on --purple-tint when there is none. src is a placeholder's
 * static path, a signed URL from the API, or a local preview of a picked file.
 */
export function Avatar({
  src,
  name,
  alt = "",
  className,
}: {
  src: string | null | undefined;
  /** Used for the initials fallback */
  name: string;
  /** Give alt text where the picture is the only sign of who it is */
  alt?: string;
  className?: string;
}) {
  return (
    <span
      data-slot="avatar"
      className={cn(
        "relative inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple-tint text-sm font-medium text-purple-strong select-none",
        className,
      )}
    >
      {src ? (
        <Image src={src} alt={alt} width={160} height={160} unoptimized className="size-full object-cover" />
      ) : (
        <>
          <span aria-hidden>{initials(name)}</span>
          {alt && <span className="sr-only">{alt}</span>}
        </>
      )}
    </span>
  );
}
