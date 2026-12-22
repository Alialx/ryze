import { Avatar } from "@/components/ui/avatar";
import { PLACEHOLDER_AVATARS } from "@/lib/avatars";

/**
 * Three overlapping circles on soft --purple-tint rings: the larger middle one in front
 * (usually the team), placeholders or people on either side.
 */
export function AvatarStack({
  center,
  left = PLACEHOLDER_AVATARS[1],
  right = PLACEHOLDER_AVATARS[2],
}: {
  center: React.ReactNode;
  left?: string | null;
  right?: string | null;
}) {
  return (
    <div className="flex items-center justify-center" aria-hidden>
      <span className="-mr-4 rounded-full bg-purple-tint p-1.5">
        <Avatar src={left} name="" className="size-14 ring-2 ring-card" />
      </span>
      <span className="relative z-10 rounded-full bg-purple-tint p-2">{center}</span>
      <span className="-ml-4 rounded-full bg-purple-tint p-1.5">
        <Avatar src={right} name="" className="size-14 ring-2 ring-card" />
      </span>
    </div>
  );
}
