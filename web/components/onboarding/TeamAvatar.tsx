import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/** The team's logo, or its initials in white on --purple-strong when it has none. */
export function TeamAvatar({ name, logoUrl, className }: { name: string; logoUrl: string | null | undefined; className?: string }) {
  return (
    <Avatar
      src={logoUrl}
      name={name || "Team"}
      alt={name ? `${name} logo` : ""}
      className={cn("size-20 text-xl ring-2 ring-card", !logoUrl && "bg-purple-strong text-white", className)}
    />
  );
}
