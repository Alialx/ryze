import { ChevronDown, type LucideIcon } from "lucide-react";

import type { Player } from "@/lib/api";
import { initials } from "@/lib/avatars";
import { avatarStack, type Pill as PillColors } from "@/lib/home";
import { cn } from "@/lib/utils";

/** A section title on Home: same size everywhere, with room for a chip or action on the right. */
export function SectionHeading({
  id,
  children,
  aside,
}: {
  id?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <h2 id={id} className="text-xl">
        {children}
      </h2>
      {aside}
    </div>
  );
}

/** A white card with the design system's edge and shadow, padded for compact content. */
export function HomeCard({ className, children, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-card border border-separator bg-card p-5 text-card-foreground shadow-card", className)}
      {...props}
    >
      {children}
    </section>
  );
}

/** A rounded-square tile with an icon, in solid colours from the tokens. */
export function IconTile({
  icon: Icon,
  background,
  color,
  size = "md",
}: {
  icon: LucideIcon;
  background: string;
  color: string;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center",
        size === "md" ? "size-11 rounded-[14px]" : "size-7 rounded-[9px]",
      )}
      style={{ background: `var(${background})`, color: `var(${color})` }}
      aria-hidden
    >
      <Icon className={size === "md" ? "size-5" : "size-3.5"} strokeWidth={size === "md" ? 1.75 : 2} />
    </span>
  );
}

/** A status, priority or change pill. Colours are token names. */
export function Pill({ colors, children, className }: { colors: PillColors; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        colors.border && "border",
        className,
      )}
      style={{
        background: `var(${colors.background})`,
        color: `var(${colors.text})`,
        borderColor: colors.border ? `var(${colors.border})` : undefined,
      }}
    >
      {children}
    </span>
  );
}

/** Initials in a circle. Solid purple fills with white text, which meets AA. */
export function PlayerAvatar({ player, className }: { player: Pick<Player, "ign">; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-purple text-[11px] font-medium text-white",
        className,
      )}
      aria-hidden
    >
      {initials(player.ign)}
    </span>
  );
}

/** Overlapping avatars with a ring, at most 5, then +N. */
export function AvatarStack({ players, ringClass }: { players: Player[]; ringClass: string }) {
  const { shown, more } = avatarStack(players);
  return (
    <div className="flex items-center" role="img" aria-label={players.map((p) => p.ign).join(", ")}>
      {shown.map((player, index) => (
        <PlayerAvatar
          key={player.id}
          player={player}
          className={cn("size-8 ring-2", ringClass, index > 0 && "-ml-2", index % 2 ? "bg-purple" : "bg-purple-strong")}
        />
      ))}
      {more > 0 && (
        <span className={cn("-ml-2 flex size-8 items-center justify-center rounded-full bg-brain-light text-xs font-medium text-purple-strong ring-2", ringClass)}>
          +{more}
        </span>
      )}
    </div>
  );
}

/** Native selects and inputs in forms on Home share the input's look. */
export const FIELD_CLASS =
  "h-10 w-full min-w-0 rounded-[12px] border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

/** A native select with the app's own arrow, since browsers draw theirs tight against the edge. */
export function SelectField({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <span className={cn("relative block w-full", className)}>
      <select className={cn(FIELD_CLASS, "appearance-none pr-9 text-foreground")} {...props}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden
      />
    </span>
  );
}

/** A labelled form field. */
export function Field({ label, htmlFor, children, className }: { label: string; htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
