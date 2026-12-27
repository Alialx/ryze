"use client";

import { Circle, Eraser, Hand, MousePointer2, MoveUpRight, Pencil, Type, Undo2, Users, type LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useEffectEvent, useState } from "react";

import { ColorPopover } from "@/components/drawing/ColorPopover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { COLOR_LABELS, COLORS, colorToken, type ShapeColor, type Surface, type Tool } from "@/lib/drawing";
import { cn } from "@/lib/utils";

const TOOLS: { tool: Tool; label: string; icon: LucideIcon }[] = [
  { tool: "select", label: "Point", icon: MousePointer2 },
  { tool: "move", label: "Move", icon: Hand },
  { tool: "pen", label: "Pen", icon: Pencil },
  { tool: "arrow", label: "Arrow", icon: MoveUpRight },
  { tool: "circle", label: "Circle", icon: Circle },
  { tool: "text", label: "Text", icon: Type },
  { tool: "eraser", label: "Eraser", icon: Eraser },
];

export interface DrawingTools {
  tool: Tool;
  color: ShapeColor;
  showNames: boolean;
}

/** The chosen tool, colour and whether every name tag shows. */
export function useDrawingTools(surface: Surface): [DrawingTools, (changes: Partial<DrawingTools>) => void] {
  const [tools, setTools] = useState<DrawingTools>({ tool: "pen", color: COLORS[surface][0], showNames: false });
  return [tools, (changes) => setTools((current) => ({ ...current, ...changes }))];
}

/** True inside a toolbar that stands upright. */
const Vertical = createContext(false);

export function ToolDivider() {
  const vertical = useContext(Vertical);
  return <span aria-hidden className={cn("shrink-0 bg-separator", vertical ? "col-span-full my-1 h-px w-5" : "mx-1 h-5 w-px")} />;
}

export function ToolButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const vertical = useContext(Vertical);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:text-muted-foreground",
              pressed ? "bg-primary text-primary-foreground" : "enabled:hover:bg-accent",
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={vertical ? "left" : "top"}>{label}</TooltipContent>
    </Tooltip>
  );
}

export function DrawingToolbar({
  surface,
  tools,
  vertical = false,
  className,
  onChange,
  undo,
  children,
}: {
  surface: Surface;
  tools: DrawingTools;
  /** Upright, for the right side of a full screen. It takes two columns where one is too tall. */
  vertical?: boolean;
  className?: string;
  onChange: (changes: Partial<DrawingTools>) => void;
  /** Null when you have done nothing to undo */
  undo: (() => void) | null;
  children?: React.ReactNode;
}) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]");
    if (typing || event.shiftKey || event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    undo?.();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div
      role="group"
      aria-label="Drawing tools"
      className={cn(
        "gap-1 rounded-[24px] border border-separator bg-card p-1.5 text-card-foreground shadow-card",
        vertical
          ? "grid max-h-full shrink-0 grid-cols-1 content-start justify-items-center overflow-y-auto [@media(max-height:700px)]:grid-cols-2"
          : "flex flex-wrap items-center",
        className,
      )}
    >
      <Vertical value={vertical}>
        {TOOLS.map(({ tool, label, icon: Icon }) => (
          <ToolButton key={tool} label={label} pressed={tools.tool === tool} onClick={() => onChange({ tool })}>
            <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
          </ToolButton>
        ))}
        <ToolDivider />
        {COLORS[surface].map((color) => (
          <ToolButton key={color} label={COLOR_LABELS[color]} pressed={tools.color === color} onClick={() => onChange({ color })}>
            <span
              aria-hidden
              className="size-[18px] rounded-full border-2 border-card outline outline-border"
              style={{ backgroundColor: colorToken(color, surface) }}
            />
          </ToolButton>
        ))}
        <ColorPopover surface={surface} color={tools.color} vertical={vertical} onChange={(color) => onChange({ color })} />
        <ToolDivider />
        <ToolButton label="Undo" disabled={!undo} onClick={() => undo?.()}>
          <Undo2 className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </ToolButton>
        <ToolButton label="Show names" pressed={tools.showNames} onClick={() => onChange({ showNames: !tools.showNames })}>
          <Users className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </ToolButton>
        {children}
      </Vertical>
    </div>
  );
}
