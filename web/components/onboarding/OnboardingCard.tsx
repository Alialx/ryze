import { cn } from "@/lib/utils";

/**
 * The centred card of Create team, profile, Invite and Join: an avatar row on top,
 * a bold centred title, a muted subtitle, then the step's content and buttons.
 */
export function OnboardingCard({
  top,
  title,
  subtitle,
  children,
  className,
}: {
  top?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rise flex w-full max-w-[400px] flex-col gap-6 rounded-card border border-separator bg-card px-5 py-8 text-card-foreground shadow-card sm:px-8",
        className,
      )}
    >
      {top}
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/** The full-width primary button with an outline button under it. */
export function CardActions({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-3">{children}</div>;
}

/** A message under a form, read out when it appears. */
export function FormError({ id, children }: { id?: string; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="text-center text-sm text-purple-strong">
      {children}
    </p>
  );
}

/** Classes for full-width buttons in onboarding cards. */
export const CARD_BUTTON = "h-12 w-full text-base";
export const CARD_PRIMARY =
  "h-12 w-full bg-purple text-base text-white hover:bg-purple-strong active:bg-purple-strong disabled:bg-purple disabled:text-white";
