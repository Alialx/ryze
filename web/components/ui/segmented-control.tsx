"use client";

import { useId, useState } from "react";

import { cn } from "@/lib/utils";

/** iOS-style segments with a thumb that slides to the chosen one. Built on radio buttons. */
export function SegmentedControl({
  label,
  options,
  defaultValue,
  value: controlled,
  onValueChange,
  className,
}: {
  label: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  /** Give this instead of defaultValue when the choice is kept elsewhere, such as in the address */
  value?: string;
  onValueChange?: (value: string) => void;
  className?: string;
}) {
  const name = useId();
  const [chosen, setChosen] = useState(defaultValue);
  const value = controlled ?? chosen;
  const index = options.findIndex((option) => option.value === value);

  return (
    <fieldset className={cn("rounded-full bg-secondary p-1", className)}>
      <legend className="sr-only">{label}</legend>
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-primary transition-transform duration-500 ease-glide motion-reduce:transition-none"
          style={{ width: `${100 / options.length}%`, transform: `translateX(${index * 100}%)` }}
          aria-hidden
        />
        {options.map((option) => (
          <label
            key={option.value}
            className="relative flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-sm text-muted-foreground transition-colors duration-300 has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => {
                setChosen(option.value);
                onValueChange?.(option.value);
              }}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
