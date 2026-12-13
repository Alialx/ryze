import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** A quiet empty state that says what will appear here once it is built. */
export function Placeholder({
  icon: Icon,
  label,
  description,
  className,
}: {
  icon?: LucideIcon;
  label: string;
  description?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-36 flex-col items-center justify-center gap-1 rounded-inner bg-secondary px-6 py-8 text-center",
        className,
      )}
    >
      {Icon && <Icon className="mb-2 size-5 text-muted-foreground" strokeWidth={1.75} aria-hidden />}
      <p className="text-sm font-medium">{label}</p>
      {description && <p className="max-w-xs text-sm text-pretty text-muted-foreground">{description}</p>}
    </div>
  );
}

/** A white rounded card from the design system, with an optional title. */
export function Card({
  title,
  className,
  children,
}: {
  title?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-card border border-separator bg-card p-5 text-card-foreground shadow-card sm:p-6",
        className,
      )}
    >
      {title && <h2 className="mb-4 text-lg">{title}</h2>}
      {children}
    </section>
  );
}

export function PageHeader({ title, description }: { title: React.ReactNode; description?: string }) {
  return (
    <div className="mt-2 mb-6 flex flex-col gap-1 lg:mb-8">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </div>
  );
}
