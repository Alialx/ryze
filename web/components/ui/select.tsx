"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

import { FIELD_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

export interface SelectOption<Value extends string> {
  value: Value;
  label: string;
}

/**
 * The app's own drop-down list, in place of the browser's. className styles the closed field.
 * Arrow keys, typing a letter, Enter and Escape work as in a native select.
 */
export function Select<Value extends string>({
  id,
  value,
  options,
  disabled,
  className,
  onChange,
}: {
  id?: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  disabled?: boolean;
  className?: string;
  onChange: (value: Value) => void;
}) {
  return (
    <SelectPrimitive.Root
      items={options}
      value={value}
      disabled={disabled}
      modal={false}
      onValueChange={(next) => next !== null && onChange(next)}
    >
      <SelectPrimitive.Trigger
        id={id}
        className={cn(FIELD_CLASS, "group flex h-10 cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-default", className)}
      >
        {/* Empty, not a raw id, while the options load */}
        <SelectPrimitive.Value className="min-w-0 truncate">{options.find((option) => option.value === value)?.label ?? ""}</SelectPrimitive.Value>
        <SelectPrimitive.Icon className="shrink-0 text-muted-foreground transition-[rotate,color] group-focus-visible:text-purple group-data-popup-open:rotate-180 group-data-popup-open:text-purple">
          <ChevronDown className="size-4" strokeWidth={1.75} aria-hidden />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner className="isolate z-50 outline-none" sideOffset={6} alignItemWithTrigger={false}>
          <SelectPrimitive.Popup className="max-h-(--available-height) w-(--anchor-width) min-w-40 origin-(--transform-origin) overflow-y-auto rounded-inner border border-separator bg-popover p-1.5 text-popover-foreground shadow-card duration-100 outline-none data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95">
            <SelectPrimitive.List>
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-[12px] px-2.5 py-2 text-sm outline-none select-none data-highlighted:bg-accent data-selected:font-medium data-selected:text-purple-strong"
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="shrink-0 text-purple">
                    <Check className="size-4" strokeWidth={1.75} aria-hidden />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
