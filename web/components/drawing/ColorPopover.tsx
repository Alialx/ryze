"use client";

import { Popover } from "@base-ui/react/popover";
import { Palette } from "lucide-react";
import { lazy, Suspense, useState } from "react";

import type { ColorSwatch } from "@/components/arc/color-picker/color-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { colorToken, isCustomColor, type CustomColor, type ShapeColor, type Surface } from "@/lib/drawing";
import { cn } from "@/lib/utils";

// Loaded when first opened, so that boards don't carry its animation library
const ColorPicker = lazy(() => import("@/components/arc/color-picker/color-picker"));

const SAVED_KEY = "ryze.drawing-colors";
const STARTERS = ["#F08C3A", "#F2C230", "#E754A6", "#17A2A2"];

/** The colours saved in this browser, or a few to start with. */
function savedSwatches(): ColorSwatch[] {
  let colors: unknown = null;
  try {
    colors = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null");
  } catch {
    // Storage is blocked or was changed by hand
  }
  const list = Array.isArray(colors) ? colors.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) : STARTERS;
  return list.map((color, n) => ({ id: `saved-${n}`, color }));
}

/** A colour as the picker reads it: a quick colour is looked up from its design token. */
function hexOf(color: ShapeColor, surface: Surface): string {
  if (isCustomColor(color)) return color;
  const token = colorToken(color, surface).slice("var(".length, -1);
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
}

function Picker({ surface, color, onChange }: { surface: Surface; color: ShapeColor; onChange: (color: CustomColor) => void }) {
  const [swatches, setSwatches] = useState(savedSwatches);
  return (
    <ColorPicker
      inline
      opacity={false}
      label="Drawing colour"
      value={hexOf(color, surface)}
      onValueChange={(hex) => onChange(hex.toLowerCase() as CustomColor)}
      // Lines on a VOD have a dark edge; a board is white
      background={surface === "vod" ? "#111111" : "#FFFFFF"}
      swatches={swatches}
      onSwatchesChange={(changed) => {
        // Saving a colour again moves it to the front
        const next = changed.filter((swatch, n) => changed.findIndex((other) => other.color.toUpperCase() === swatch.color.toUpperCase()) === n);
        setSwatches(next);
        try {
          localStorage.setItem(SAVED_KEY, JSON.stringify(next.map((swatch) => swatch.color)));
        } catch {
          // Storage is blocked or full: they last until the page closes
        }
      }}
    />
  );
}

/** The toolbar button for any other colour. It shows the colour while that is the one in use. */
export function ColorPopover({
  surface,
  color,
  vertical,
  onChange,
}: {
  surface: Surface;
  color: ShapeColor;
  vertical: boolean;
  onChange: (color: CustomColor) => void;
}) {
  const [open, setOpen] = useState(false);
  const custom = isCustomColor(color);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Popover.Trigger
              type="button"
              aria-label={custom ? `More colours, ${color} in use` : "More colours"}
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                custom ? "bg-primary text-primary-foreground" : open ? "bg-purple-tint text-purple-strong" : "hover:bg-accent",
              )}
            >
              {custom ? (
                <span
                  aria-hidden
                  className="size-[18px] rounded-full border-2 border-card outline outline-border"
                  style={{ backgroundColor: color }}
                />
              ) : (
                <Palette className="size-[18px]" strokeWidth={1.75} aria-hidden />
              )}
            </Popover.Trigger>
          }
        />
        <TooltipContent side={vertical ? "left" : "top"}>More colours</TooltipContent>
      </Tooltip>
      <Popover.Portal>
        <Popover.Positioner side={vertical ? "left" : "bottom"} sideOffset={10} collisionPadding={12} className="isolate z-50">
          <Popover.Popup
            aria-label="More colours"
            className="max-h-(--available-height) w-72 max-w-[calc(100vw-1.5rem)] origin-(--transform-origin) overflow-y-auto rounded-card border border-separator bg-popover p-3.5 text-popover-foreground shadow-card duration-100 outline-none data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95"
          >
            <Suspense fallback={<Skeleton className="h-[330px] w-full rounded-inner" />}>
              <Picker surface={surface} color={color} onChange={onChange} />
            </Suspense>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
