import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/** A titled white group of rows with inset dividers. Put GroupedRow inside. */
export function GroupedList({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h2 className="px-5 font-sans text-sm font-medium tracking-normal text-muted-foreground">{title}</h2>}
      <ul className="overflow-hidden rounded-card border border-separator bg-card text-card-foreground shadow-card">
        {children}
      </ul>
    </section>
  );
}

export function GroupedRow({
  icon: Icon,
  label,
  description,
  detail,
  href,
  onNavigate,
}: {
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  description?: string;
  /** Short status on the right */
  detail?: string;
  href?: string;
  onNavigate?: () => void;
}) {
  const content = (
    <>
      {Icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-purple-tint text-purple">
          <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </span>
      )}
      <span className="flex min-w-0 flex-1 items-center gap-3 border-b border-separator py-3.5 pr-5 group-last/row:border-transparent">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{label}</span>
          {description && <span className="text-sm text-pretty text-muted-foreground">{description}</span>}
        </span>
        {detail && <span className="shrink-0 text-sm text-muted-foreground">{detail}</span>}
        {href && <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />}
      </span>
    </>
  );
  const layout = "flex min-h-14 items-center gap-4 pl-5";

  return (
    <li className="group/row">
      {href ? (
        <Link
          href={href}
          onClick={onNavigate}
          className={cn(
            layout,
            "transition-colors duration-200 hover:bg-secondary active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
          )}
        >
          {content}
        </Link>
      ) : (
        <div className={layout}>{content}</div>
      )}
    </li>
  );
}
