import { cn } from "@/lib/utils";

/** A labelled box that marks where real content will go. */
export function Placeholder({
  label,
  description,
  className,
  children,
}: {
  label: string;
  description?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-32 flex-col gap-1 rounded-inner border border-dashed border-foreground/15 p-5",
        className,
      )}
    >
      <p className="text-sm font-medium">{label}</p>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      {children}
    </div>
  );
}

/** A white rounded card from the design system. */
export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("rounded-card border bg-card p-6", className)}>{children}</section>;
}

export function PageHeader({ title, description }: { title: React.ReactNode; description?: string }) {
  return (
    <div className="mb-6 flex flex-col gap-1">
      <h1 className="text-3xl">{title}</h1>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}
