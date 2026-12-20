"use client";

import { useId } from "react";

import type { AvatarArt as Art } from "@/lib/avatarArt";
import { cn } from "@/lib/utils";

/**
 * One of the placeholder avatars drawn inline, so its eyes can be moved from code.
 * Gradient ids are made unique per instance, so the same avatar can show twice on a page.
 */
export function AvatarArt({
  art,
  className,
  eyesRef,
}: {
  art: Art;
  className?: string;
  /** The #eyes group, for translating toward the pointer */
  eyesRef?: React.Ref<SVGGElement>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fill = `avatar-${uid}-fill`;
  const shine = `avatar-${uid}-shine`;
  return (
    <svg viewBox="0 0 200 200" aria-hidden focusable="false" className={cn("size-full", className)}>
      <defs>
        <radialGradient id={fill} cx="38%" cy="30%" r="80%">
          <stop offset="0" stopColor={art.stops[0]} />
          <stop offset="0.55" stopColor={art.stops[1]} />
          <stop offset="1" stopColor={art.stops[2]} />
        </radialGradient>
        <radialGradient id={shine} cx="35%" cy="25%" r="35%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="avatar-body">
        <path d={art.body} fill={`url(#${fill})`} />
        <path d={art.body} fill={`url(#${shine})`} />
      </g>
      <g ref={eyesRef} className="avatar-eyes">
        <g className="eye eye-left">
          <ellipse className="pupil" cx="82" cy="100" rx="9.5" ry="14" fill="#2A1F1D" />
          <circle className="glint" cx="85" cy="93" r="3" fill="#fff" />
        </g>
        <g className="eye eye-right">
          <ellipse className="pupil" cx="118" cy="100" rx="9.5" ry="14" fill="#2A1F1D" />
          <circle className="glint" cx="121" cy="93" r="3" fill="#fff" />
        </g>
      </g>
    </svg>
  );
}
