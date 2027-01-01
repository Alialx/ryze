import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

type IconProps = {
  icon: IconSvgElement;
  size?: 14 | 16 | 18 | 20;
  className?: string;
};

/** Decorative stroke icon. Put the accessible name on the enclosing control. */
export function Icon({ icon, size = 16, className }: IconProps) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.6} color="currentColor" className={className} aria-hidden="true" />;
}
