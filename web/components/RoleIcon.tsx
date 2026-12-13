import Image from "next/image";

import type { Role } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Lane position icons from public/brand/lane-positions (72 x 72 PNGs). */
const FILES: Record<Role, string> = {
  top: "Position_Challenger-Top.png",
  jungle: "Position_Challenger-Jungle.png",
  mid: "Position_Challenger-Mid.png",
  bot: "Position_Challenger-Bot.png",
  support: "Position_Challenger-Support.png",
};

export const ROLE_LABELS: Record<Role, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export function RoleIcon({
  role,
  className,
  title,
}: {
  role: Role;
  className?: string;
  /** Unused: kept so RoleIcon fits props that take an icon component */
  strokeWidth?: number;
  /** Give a title where the icon is the only sign of the role */
  title?: string;
}) {
  return (
    <Image
      src={`/brand/lane-positions/${FILES[role]}`}
      alt={title ?? ""}
      aria-hidden={title ? undefined : true}
      width={72}
      height={72}
      unoptimized
      className={cn("size-[18px] shrink-0 object-contain", className)}
    />
  );
}

/** A RoleIcon fixed to one role, for props that take an icon component. */
export function roleIcon(role: Role) {
  function Icon(props: { className?: string; strokeWidth?: number }) {
    return <RoleIcon role={role} {...props} />;
  }
  Icon.displayName = `RoleIcon(${role})`;
  return Icon;
}
