"use client";

import { Popover } from "@base-ui/react/popover";
import {
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Info,
  Lightbulb,
  MessageSquare,
  Mic,
  PenTool,
  Presentation,
  RefreshCw,
  Swords,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { RoleIcon } from "@/components/RoleIcon";
import { boardHref, citationHref, drawingHref, useAsk, useAskSuggestions } from "@/components/shell/AskPanel";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError, useAskStatus, useSearch, type SearchResults } from "@/lib/api";
import { modelDisplayName, planQuestion, questionHint } from "@/lib/ask-question";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import { BARE_FIELD_CLASS, FIELD_BOX_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

const KIND_ICONS: Record<string, LucideIcon> = {
  vod: FileVideo,
  audio: FileAudio,
  image: ImageIcon,
  sheet: FileSpreadsheet,
};

type Row =
  | { type: "ask"; key: string; label: string; hint: string }
  | { type: "result"; key: string; label: string; detail: string; href: string; icon: React.ReactNode };

function resultRows(results: SearchResults | undefined, isCoach: boolean): Row[] {
  if (!results) return [];
  const icon = (Icon: LucideIcon) => <Icon className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />;
  return [
    ...results.players.map((p) => ({
      type: "result" as const,
      key: `player-${p.id}`,
      label: p.ign,
      detail: "Player",
      href: `${APP_ROOT}/players/${p.id}`,
      icon: <RoleIcon role={p.role} className="size-4" />,
    })),
    ...results.opponents.map((o) => ({
      type: "result" as const,
      key: `opponent-${o.id}`,
      label: o.name,
      detail: "Opponent",
      href: `${APP_ROOT}/opponents/${o.id}`,
      icon: icon(Swords),
    })),
    ...results.sources.map((s) => ({
      type: "result" as const,
      key: `source-${s.id}`,
      label: s.title || s.filename,
      detail: "File",
      href: citationHref({ source_id: s.id, source_kind: s.kind, vod_seconds: null }),
      icon: icon(KIND_ICONS[s.kind] ?? FileText),
    })),
    ...results.insights.map((i) => ({
      type: "result" as const,
      key: `insight-${i.id}`,
      label: i.summary,
      detail: "Insight",
      // A VOD insight opens at its moment; others open the review queue, or home for players.
      href:
        i.source_kind === "vod"
          ? citationHref(i)
          : isCoach
            ? `${APP_ROOT}/insights`
            : APP_ROOT,
      icon: icon(Lightbulb),
    })),
    ...(results.drawings ?? []).map((d) => ({
      type: "result" as const,
      key: `drawing-${d.id}`,
      label: d.name,
      detail: "Drawing",
      href: drawingHref(d),
      icon: icon(PenTool),
    })),
    ...(results.boards ?? []).map((b) => ({
      type: "result" as const,
      key: `board-${b.id}`,
      label: b.name,
      detail: "Board",
      href: boardHref(b.id),
      icon: icon(Presentation),
    })),
  ];
}

/** Waits until typing pauses, so each keystroke doesn't start a search. */
function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function statusTime(value: string): string {
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

interface AskPillProps {
  /** "up" opens the results above the pill, for a pill near the bottom of the screen. */
  placement?: "down" | "up";
  /** Off when suggested questions already show beside the pill, as on Home. */
  suggestions?: boolean;
  /** The border colour of the pill and the chat button beside it. */
  borderClass?: string;
}

/**
 * The one entry point for asking and searching: in the header, or in the Ask Ryze card on Home.
 * Only one is on screen at a time, so Ctrl+K always has one place to go.
 */
export function AskPill({ placement = "down", suggestions = true, borderClass = "border-field" }: AskPillProps) {
  const router = useRouter();
  const { ask, openChat, pending } = useAsk();
  const suggestionList = useAskSuggestions();
  const isCoach = useMemberRole().staffView;
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [active, setActive] = useState(0);

  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, 150);
  const search = useSearch(debounced);
  const status = useAskStatus(statusOpen);
  const results = trimmed ? resultRows(search.data, isCoach) : [];
  const askRow: Row = pending
    ? { type: "ask", key: "ask", label: "Ryze is still answering", hint: "Open the answer in progress" }
    : { type: "ask", key: "ask", label: `Ask Ryze: ${trimmed}`, hint: questionHint(planQuestion(trimmed)) };
  const rows: Row[] = trimmed ? [askRow, ...results] : [];
  const activeIndex = Math.min(active, Math.max(rows.length - 1, 0));

  // Ctrl+K, or Cmd+K on a Mac, focuses the pill from anywhere in the app.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function finish() {
    setQuery("");
    setActive(0);
    setOpen(false);
    inputRef.current?.blur();
  }

  function askRyze(question: string) {
    ask(question);
    finish();
  }

  function choose(row: Row) {
    if (row.type === "ask") {
      askRyze(trimmed);
    } else {
      router.push(row.href);
      finish();
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (query) setQuery("");
      else finish();
    } else if (event.key === "ArrowDown" && rows.length) {
      event.preventDefault();
      setOpen(true);
      setActive((activeIndex + 1) % rows.length);
    } else if (event.key === "ArrowUp" && rows.length) {
      event.preventDefault();
      setActive((activeIndex - 1 + rows.length) % rows.length);
    } else if (event.key === "Enter" && rows.length) {
      event.preventDefault();
      choose(rows[activeIndex]);
    }
  }

  const optionId = (index: number) => `${listId}-option-${index}`;
  const showList = open && trimmed.length > 0;
  const showDropdown = open && (trimmed.length > 0 || suggestions);

  return (
    <div className="flex w-full items-center gap-2">
      <div
        className="relative min-w-0 flex-1"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        {/* 36px icons in a 48px pill: 6px from its edges, border included, and 4px apart. */}
        <div
          className={cn(
            FIELD_BOX_CLASS,
            "flex h-12 items-center gap-1 rounded-full pr-[5px] pl-4 shadow-card duration-200",
            borderClass,
          )}
        >
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Ask Ryze or search"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && rows.length ? optionId(activeIndex) : undefined}
            placeholder="Ask Ryze or search notes, files and players"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className={cn(BARE_FIELD_CLASS, "h-full")}
          />
          <button
            type="button"
            disabled
            aria-label="Ask by voice (coming soon)"
            title="Ask by voice (coming soon)"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground disabled:cursor-not-allowed"
          >
            <Mic className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
          <Popover.Root open={statusOpen} onOpenChange={setStatusOpen}>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Popover.Trigger
                      type="button"
                      aria-label="Status and privacy"
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        statusOpen ? "bg-purple-tint text-purple-strong" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                      )}
                    >
                      <Info className="size-4" strokeWidth={1.75} aria-hidden />
                    </Popover.Trigger>
                  }
                />
                <TooltipContent>Status and privacy</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Popover.Portal>
              <Popover.Positioner
                side={placement === "up" ? "top" : "bottom"}
                align="end"
                sideOffset={8}
                className="z-50"
              >
                <Popover.Popup className="w-80 max-w-[calc(100vw-2rem)] rounded-card border border-separator bg-popover p-4 text-popover-foreground shadow-card">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <Popover.Title className="text-sm font-medium">Model status</Popover.Title>
                    <button
                      type="button"
                      aria-label="Refresh model status"
                      disabled={status.isFetching}
                      onClick={() => void status.refetch()}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={cn("size-4", status.isFetching && "animate-spin")} strokeWidth={1.75} aria-hidden />
                    </button>
                  </div>
                  {status.isPending && <p role="status" className="text-sm text-muted-foreground">Checking model status…</p>}
                  {status.isError && (
                    <p role="alert" className="text-sm text-purple-strong">
                      {status.error instanceof ApiError && status.error.detail
                        ? status.error.detail
                        : "Model status is temporarily unavailable."}
                    </p>
                  )}
                  {status.data && (
                    <>
                      <dl className="flex flex-col gap-3 text-sm">
                        {status.data.models.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <dt className="text-xs text-muted-foreground">
                              {status.data.mode === "stub" ? "Mode" : "Models"}
                            </dt>
                            <dd>
                              <ul className="flex flex-wrap gap-1.5">
                                {status.data.models.map((model) => (
                                  <li key={model} className="rounded-full bg-secondary px-3 py-1 text-xs">
                                    {modelDisplayName(model)}
                                  </li>
                                ))}
                              </ul>
                            </dd>
                          </div>
                        )}
                        {status.data.requests_today && (
                          <div className="flex flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">Requests made</dt>
                            <dd className="tabular-nums">
                              {status.data.requests_today.used} of {status.data.requests_today.limit}
                            </dd>
                          </div>
                        )}
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-xs text-muted-foreground">Question limit for demo</dt>
                          <dd className="tabular-nums">
                            {status.data.ai_questions
                              ? `${status.data.ai_questions.remaining} of ${status.data.ai_questions.limit} left`
                              : "No limit in local mode"}
                          </dd>
                        </div>
                      </dl>
                      <div className="mt-4 flex flex-col gap-1 border-t border-separator pt-3">
                        <p className="text-xs font-medium">Data privacy</p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Task lookups are answered within Ryze. For AI questions, Ryze sends your question and up to
                          10 brief excerpts from records you can access to OpenRouter and its model provider. For
                          follow-ups, it may also send up to three recent questions and shortened answers from this
                          chat as context. Free-model providers may retain prompts under their own policies, so avoid
                          including personal details. Your OpenRouter key is never exposed to your browser.
                        </p>
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">Updated {statusTime(status.data.checked_at)}</p>
                    </>
                  )}
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>

        {showDropdown && (
          <div
            className={cn(
              "absolute inset-x-0 z-40 overflow-hidden",
              placement === "up" ? "bottom-full mb-2" : "top-full mt-2",
              "rounded-[24px] border border-separator bg-popover p-2 text-popover-foreground shadow-card",
            )}
          >
            {!trimmed ? (
              <div className="flex flex-col gap-2 p-2">
                <p className="text-xs font-medium text-muted-foreground">Try asking</p>
                <div className="flex flex-wrap gap-2">
                  {suggestionList.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => askRyze(suggestion)}
                      className="rounded-full bg-purple-tint px-3.5 py-1.5 text-sm text-purple-strong transition-colors hover:bg-brain-light focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover focus-visible:outline-none"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul id={listId} role="listbox" aria-label="Ask Ryze and search results" className="flex flex-col">
                {rows.map((row, index) => {
                  const isActive = index === activeIndex;
                  return (
                    <li key={row.key} role="none" className="contents">
                      {index === 1 && (
                        <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                          Results
                        </p>
                      )}
                      <div
                        id={optionId(index)}
                        role="option"
                        aria-selected={isActive}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseMove={() => setActive(index)}
                        onClick={() => choose(row)}
                        className={cn(
                          "flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] px-3 text-sm",
                          isActive && "bg-secondary",
                        )}
                      >
                        {row.type === "ask" ? (
                          <>
                            <span className="flex min-w-0 flex-1 flex-col py-1.5">
                              <span className="truncate font-medium">{row.label}</span>
                              <span className="truncate text-xs text-muted-foreground">{row.hint}</span>
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">Enter</span>
                          </>
                        ) : (
                          <>
                            {row.icon}
                            <span className="min-w-0 flex-1 truncate">{row.label}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">{row.detail}</span>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
                {rows.length === 1 && (
                  <li role="none" className="px-3 pt-2 pb-1.5 text-sm text-muted-foreground">
                    {search.isFetching || debounced !== trimmed ? "Searching" : "No matches in your team's notes"}
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label="Open chat"
                onClick={openChat}
                className={cn(
                  "flex size-12 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-card transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  borderClass,
                )}
              >
                <MessageSquare className="size-4" strokeWidth={1.75} aria-hidden />
              </button>
            }
          />
          <TooltipContent>Open chat</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}
