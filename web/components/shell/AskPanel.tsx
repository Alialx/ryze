"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Check, ChevronDown, Copy, FileText, Lightbulb, PenTool, Play, Presentation, RotateCcw, Swords, User, X } from "lucide-react";
import Link from "next/link";
import { createContext, Fragment, lazy, Suspense, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  api,
  ApiError,
  queryKeys,
  useCalendar,
  usePlayers,
  useSearch,
  type AskChat,
  type Citation,
  type SavedAskAnswer,
  type SearchResults,
} from "@/lib/api";
import { answerText, boardId, drawingId, isAiWritten, leadLine, numberCitations, type NumberedCitation } from "@/lib/ask-citations";
import { HELP_SUGGESTIONS, planQuestion, progressMessage, type QuestionKind } from "@/lib/ask-question";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import { BARE_FIELD_CLASS, FIELD_BOX_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

// Loaded with the first question, so that pages don't carry its animation library
const TextShimmer = lazy(() => import("@/components/arc/text-shimmer/text-shimmer"));

interface AskContextValue {
  /** Opens the chat and asks the question in it. */
  ask: (question: string) => void;
  /** Opens the chat without asking anything. */
  openChat: () => void;
  /** A question is being answered; a new one waits until it is done. */
  pending: boolean;
}

const AskContext = createContext<AskContextValue | null>(null);

/** Opens the Ask Ryze chat from anywhere in the app. */
export function useAsk(): AskContextValue {
  const context = useContext(AskContext);
  if (!context) throw new Error("useAsk needs AskProvider");
  return context;
}

/**
 * Three questions built from the team's own data: the next opponent, a player's tasks (or the
 * member's own, for players) and the last debrief. Fixed examples fill in while data loads.
 */
export function useAskSuggestions(): string[] {
  const isPlayer = useMemberRole().role === "player";
  const calendar = useCalendar();
  const players = usePlayers();
  const opponent =
    calendar.data?.up_next?.opponent ?? calendar.data?.events.find((event) => event.opponent)?.opponent ?? null;
  const player = players.data?.[0];
  return [
    opponent ? `What did we note about ${opponent.name}?` : HELP_SUGGESTIONS[0],
    isPlayer ? "Show my action items" : player ? `Show ${player.ign}'s action items` : HELP_SUGGESTIONS[1],
    HELP_SUGGESTIONS[2],
  ];
}

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

/** A small number at the top right of a sentence's end: hover names the source, click opens it. */
function CitationNumber({ source, onClick }: { source: NumberedCitation; onClick: () => void }) {
  const { number, citation } = source;
  const time = citation.vod_seconds != null ? formatClock(citation.vod_seconds) : null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={citationHref(citation)}
            onClick={onClick}
            aria-label={`Source ${number}: ${citation.label}${time ? ` at ${time}` : ""}`}
            className="rounded-sm px-1 py-0.5 text-xs font-medium text-purple-strong tabular-nums hover:bg-purple-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {number}
          </Link>
        }
      />
      <TooltipContent>
        <span className="min-w-0 break-words">{citation.label}</span>
        {time && <span className="shrink-0 font-mono">{time}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

/** The numbers of a passage's sources, raised at its end. */
function CitationNumbers({ sources, onNavigate }: { sources: NumberedCitation[]; onNavigate: () => void }) {
  if (!sources.length) return null;
  return (
    <sup className="ml-0.5 leading-none whitespace-nowrap">
      {sources.map((source) => (
        <CitationNumber key={source.number} source={source} onClick={onNavigate} />
      ))}
    </sup>
  );
}

/** "3 sources" at the end of a response; opens the numbered list of everything it cites. */
function SourceList({ sources, onNavigate }: { sources: NumberedCitation[]; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const list = useRef<HTMLOListElement>(null);

  // The last response sits at the bottom of the chat, so its list would open out of sight.
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
        className="flex min-h-8 items-center gap-1 rounded-sm text-xs text-purple-strong hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {sources.length === 1 ? "1 source" : `${sources.length} sources`}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <ol id={listId} ref={list} className="-mx-2 flex w-[calc(100%+1rem)] flex-col">
          {sources.map(({ number, citation }) => {
            const Icon = citation.source_kind === "vod" ? Play : citation.source_kind === "board" ? Presentation : FileText;
            return (
              <li key={number}>
                <Link
                  href={citationHref(citation)}
                  onClick={onNavigate}
                  title={citation.label}
                  className="flex min-h-9 items-center gap-2 rounded-[14px] px-2 text-sm hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="w-4 shrink-0 text-xs text-muted-foreground tabular-nums">{number}</span>
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{citation.label}</span>
                  {citation.vod_seconds != null && (
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatClock(citation.vod_seconds)}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** Copies a response's text, and shows a tick for two seconds once it has. */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy the response");
    }
  };

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? "Copied" : "Copy response"}
      title={copied ? "Copied" : "Copy response"}
      className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
    </button>
  );
}

/** Where a citation leads: a VOD opens at its second, with the drawing if it is one; boards open; unlinked tasks open their row. */
export function citationHref(
  citation: Pick<Citation, "source_id" | "source_kind" | "vod_seconds"> &
    Partial<Pick<Citation, "citation_id" | "kind" | "action_item_id">>,
): string {
  if (citation.kind === "action_item" && citation.action_item_id && !citation.source_id) {
    return `${APP_ROOT}#task-${citation.action_item_id}`;
  }
  const board = boardId(citation);
  if (board) return `${APP_ROOT}/whiteboard/boards/${board}`;
  if (citation.source_kind === "vod" && citation.source_id) {
    const drawing = drawingId(citation);
    const time = citation.vod_seconds != null ? `?t=${citation.vod_seconds}${drawing ? `&drawing=${drawing}` : ""}` : "";
    return `${APP_ROOT}/vods/${citation.source_id}${time}`;
  }
  return `${APP_ROOT}/library`;
}

type FoundDrawing = NonNullable<SearchResults["drawings"]>[number];

/** Where a drawing or board found by search opens. */
export const drawingHref = (drawing: FoundDrawing) =>
  citationHref({ citation_id: `drawing:${drawing.id}`, source_id: drawing.vod_id, source_kind: "vod", vod_seconds: drawing.seconds });
export const boardHref = (id: string) =>
  citationHref({ citation_id: `board:${id}`, source_id: null, source_kind: "board", vod_seconds: null });

/** A full-height panel that slides in from the right, for Dialog content. */
export const SLIDE_OVER_CLASS =
  "top-0 right-0 left-auto flex h-svh max-h-none w-full max-w-md translate-x-0 translate-y-0 flex-col gap-6 overflow-y-auto rounded-none rounded-l-card bg-card p-6 duration-400 ease-glide data-closed:zoom-out-100 data-closed:slide-out-to-right data-open:zoom-in-100 data-open:slide-in-from-right sm:max-w-md";

/** Small labels and notes in the chat, quieter than the 14px text around them. */
const LABEL_CLASS = "font-sans text-xs font-normal tracking-normal text-faint";

const CHIP_CLASS =
  "rounded-full bg-purple-tint px-3 py-1.5 text-left text-xs text-purple-strong transition-colors hover:bg-brain-light focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none";

/** Milliseconds since running turned true, updated twice a second; 0 when not running. */
function useElapsed(running: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!running) return;
    const begin = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - begin), 500);
    return () => {
      clearInterval(timer);
      setElapsed(0);
    };
  }, [running]);
  return elapsed;
}

/** Players, opponents, files, insights, drawings and boards matching the question's main word, for dead ends. */
function SearchMatches({ term, onNavigate }: { term: string; onNavigate: () => void }) {
  const search = useSearch(term);
  const data = search.data;
  if (!term || !data) return null;
  const rows = [
    ...data.players.map((p) => ({ key: `p-${p.id}`, label: p.ign, href: `${APP_ROOT}/players/${p.id}`, Icon: User })),
    ...data.opponents.map((o) => ({ key: `o-${o.id}`, label: o.name, href: `${APP_ROOT}/opponents/${o.id}`, Icon: Swords })),
    ...data.sources.map((s) => ({
      key: `s-${s.id}`,
      label: s.title || s.filename,
      href: citationHref({ source_id: s.id, source_kind: s.kind, vod_seconds: null }),
      Icon: FileText,
    })),
    ...data.insights.map((i) => ({ key: `i-${i.id}`, label: i.summary, href: citationHref(i), Icon: Lightbulb })),
    ...(data.drawings ?? []).map((d) => ({ key: `d-${d.id}`, label: d.name, href: drawingHref(d), Icon: PenTool })),
    ...(data.boards ?? []).map((b) => ({ key: `b-${b.id}`, label: b.name, href: boardHref(b.id), Icon: Presentation })),
  ].slice(0, 4);
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className={LABEL_CLASS}>Matching in your team</h3>
      <ul className="-mx-2 flex flex-col">
        {rows.map(({ key, label, href, Icon }) => (
          <li key={key}>
            <Link
              href={href}
              onClick={onNavigate}
              className="flex min-h-10 items-center gap-3 rounded-[14px] px-2 text-sm hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
              <span className="min-w-0 truncate">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The chat: about 40% of the screen beside a dimmed page, full width on phones. */
const CHAT_PANEL_CLASS =
  "top-0 right-0 left-auto flex h-svh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-card p-0 duration-400 ease-glide data-closed:zoom-out-100 data-closed:slide-out-to-right data-open:zoom-in-100 data-open:slide-in-from-right sm:w-[clamp(420px,40vw,760px)] sm:max-w-none";

const ICON_BUTTON =
  "flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

interface Turn {
  key: string;
  question: string;
  kind: QuestionKind;
  status: "pending" | "done" | "error";
  answer?: SavedAskAnswer;
  error?: string;
}

function errorText(error: unknown): string {
  return error instanceof ApiError && error.detail ? error.detail : "Ryze couldn't answer that. Try again in a moment.";
}

/** Ryze's side of one turn: progress, an error with Try again, or the answer. */
function AnswerBlock({
  turn,
  elapsed,
  onAsk,
  onRetry,
  onNavigate,
}: {
  turn: Turn;
  elapsed: number;
  onAsk: (question: string) => void;
  onRetry: () => void;
  onNavigate: () => void;
}) {
  if (turn.status === "pending") {
    const message = progressMessage(turn.kind, elapsed);
    return (
      <div role="status" className="flex flex-col gap-3">
        {/* The shimmer marks itself busy, which can keep screen readers from announcing it */}
        <span className="sr-only">{message}</span>
        <p aria-hidden className="text-sm leading-relaxed text-faint">
          <Suspense fallback={message}>
            <TextShimmer>{message}</TextShimmer>
          </Suspense>
        </p>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-full rounded-full" />
          <Skeleton className="h-4 w-11/12 rounded-full" />
          <Skeleton className="h-4 w-2/3 rounded-full" />
        </div>
      </div>
    );
  }
  if (turn.status === "error" || !turn.answer) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-sm leading-relaxed text-purple-strong">
          {turn.error ?? "Ryze couldn't answer that. Try again in a moment."}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="flex h-9 items-center gap-2 rounded-full bg-secondary px-4 text-sm transition-colors hover:bg-purple-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.98]"
        >
          <RotateCcw className="size-4" strokeWidth={1.75} aria-hidden />
          Try again
        </button>
      </div>
    );
  }

  const data = turn.answer;
  const lead = leadLine(data);
  const { sources, byClaim } = numberCitations(data.claims);
  return (
    <div className="flex flex-col gap-4">
      {data.insufficient_evidence ? (
        <>
          <p className="text-sm leading-relaxed text-muted-foreground">{data.answer}</p>
          {data.suggestions.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className={LABEL_CLASS}>Try asking</h3>
              <div className="flex flex-wrap gap-2">
                {data.suggestions.map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => onAsk(suggestion)} className={CHIP_CLASS}>
                    {suggestion}
                  </button>
                ))}
              </div>
            </section>
          )}
          {data.answered_by !== "help" && (
            <SearchMatches term={planQuestion(turn.question).keywords[0] ?? ""} onNavigate={onNavigate} />
          )}
        </>
      ) : (
        <>
          {lead && <p className="text-sm leading-relaxed text-muted-foreground">{lead}</p>}
          <TooltipProvider>
            {isAiWritten(data) ? (
              // AI-written text stays muted, as the design system asks.
              <p className="text-sm leading-relaxed text-muted-foreground">
                {data.claims.map((claim, index) => (
                  <Fragment key={index}>
                    {claim.statement}
                    <CitationNumbers sources={byClaim[index]} onNavigate={onNavigate} />{" "}
                  </Fragment>
                ))}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.claims.map((claim, index) => (
                  <li key={index} className="text-sm leading-relaxed text-foreground">
                    {claim.statement}
                    <CitationNumbers sources={byClaim[index]} onNavigate={onNavigate} />
                  </li>
                ))}
              </ul>
            )}
          </TooltipProvider>
          {sources.length > 0 && <SourceList sources={sources} onNavigate={onNavigate} />}
        </>
      )}
      <div className="flex items-center gap-1">
        <p className={LABEL_CLASS}>Ryze can make mistakes. Check important info</p>
        <CopyButton text={answerText(data)} />
      </div>
    </div>
  );
}

/** The chat box at the bottom: grows with the text, Enter sends, Shift Enter adds a line. */
function Composer({
  pending,
  onSend,
  autoFocus,
}: {
  pending: boolean;
  onSend: (question: string) => void;
  autoFocus: boolean;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const trimmed = text.trim();

  useEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [text]);

  const send = () => {
    if (!trimmed || pending) return;
    onSend(trimmed);
    setText("");
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="border-t border-separator px-4 pt-3 pb-4 sm:px-6"
    >
      <div className={cn(FIELD_BOX_CLASS, "flex items-end gap-2 rounded-[22px] py-1.5 pr-1.5 pl-4")}>
        <label htmlFor="ask-chat-input" className="sr-only">
          Ask Ryze
        </label>
        <textarea
          id="ask-chat-input"
          ref={input}
          rows={1}
          value={text}
          autoFocus={autoFocus}
          maxLength={1000}
          placeholder="Ask Ryze"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          className={cn(BARE_FIELD_CLASS, "max-h-40 min-h-9 resize-none py-2 text-base leading-snug sm:text-sm")}
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!trimmed || pending}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-accent disabled:text-muted-foreground"
        >
          <ArrowUp className="size-4" strokeWidth={2} aria-hidden />
        </button>
      </div>
    </form>
  );
}

/** A slim tab on the right edge of the screen that opens the chat. */
function EdgeTab({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Open Ask Ryze chat"
      data-shell
      className="fixed top-1/2 right-0 z-40 hidden -translate-y-1/2 flex-col items-center rounded-l-[14px] border border-r-0 border-separator bg-card px-2 py-3 text-purple-strong shadow-card transition-colors hover:bg-purple-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex"
    >
      <span className="rotate-180 text-xs font-medium [writing-mode:vertical-rl]">Ask Ryze</span>
    </button>
  );
}

function turnsFrom(chat: AskChat): Turn[] {
  return chat.turns.map((turn) => ({
    key: turn.id,
    question: turn.question,
    kind: turn.kind,
    status: "done",
    answer: turn.answer,
  }));
}

export function AskProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  // The saved chat is loaded once, the first time the chat is used.
  const loaded = useRef(false);
  const queryClient = useQueryClient();
  const suggestions = useAskSuggestions();
  const bottom = useRef<HTMLDivElement>(null);

  const answer = useMutation({
    mutationFn: api.ask,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.askStatus }),
  });
  const { mutateAsync, isPending } = answer;
  const elapsed = useElapsed(isPending);

  /** The saved chat, so a question asked straight from the pill follows on from it. */
  const loadChat = useCallback(async (): Promise<string | null> => {
    if (loaded.current) return chatId;
    loaded.current = true;
    try {
      const chat = await queryClient.fetchQuery({ queryKey: queryKeys.askChat, queryFn: api.askChat });
      setTurns((current) => (current.length ? current : turnsFrom(chat)));
      setChatId((current) => current ?? chat.chat_id);
      return chat.chat_id;
    } catch {
      // No saved chat to show: a new one starts with the next question.
      return null;
    }
  }, [chatId, queryClient]);

  const run = useCallback(
    async (key: string, question: string, currentChat: string | null) => {
      setTurns((current) =>
        current.map((turn) => (turn.key === key ? { ...turn, status: "pending", error: undefined } : turn)),
      );
      try {
        const result = await mutateAsync({ question, chatId: currentChat });
        setChatId(result.chat_id);
        setTurns((current) =>
          current.map((turn) => (turn.key === key ? { ...turn, status: "done", answer: result } : turn)),
        );
      } catch (error) {
        setTurns((current) =>
          current.map((turn) => (turn.key === key ? { ...turn, status: "error", error: errorText(error) } : turn)),
        );
      }
    },
    [mutateAsync],
  );

  const ask = useCallback(
    (next: string) => {
      const question = next.trim();
      setOpen(true);
      // One question at a time: while one is answering, the chat shows it.
      if (!question || isPending) return;
      void (async () => {
        const currentChat = loaded.current ? chatId : await loadChat();
        const key = crypto.randomUUID();
        const followUp = turns.length > 0 || currentChat !== null;
        setTurns((current) => [
          ...current,
          { key, question, kind: planQuestion(question, { followUp }).kind, status: "pending" },
        ]);
        await run(key, question, currentChat);
      })();
    },
    [chatId, isPending, loadChat, run, turns.length],
  );

  const openChat = useCallback(() => {
    setOpen(true);
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    if (open) bottom.current?.scrollIntoView({ block: "end" });
  }, [open, turns]);

  const value = useMemo(() => ({ ask, openChat, pending: isPending }), [ask, openChat, isPending]);
  const close = () => setOpen(false);

  return (
    <AskContext.Provider value={value}>
      {children}
      {!open && <EdgeTab onOpen={openChat} />}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={CHAT_PANEL_CLASS} showCloseButton={false}>
          <header className="flex items-center gap-2 border-b border-separator px-4 py-3 sm:px-6">
            <DialogTitle className="flex-1 text-base">
              Ask Ryze
            </DialogTitle>
            <DialogClose aria-label="Close" className={ICON_BUTTON}>
              <X className="size-4" strokeWidth={1.75} aria-hidden />
            </DialogClose>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6" aria-live="polite">
            {turns.length === 0 ? (
              <div className="flex h-full flex-col justify-end gap-3 pb-2">
                <h2 className="text-xl">What would you like to know?</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Ask about players, opponents, files or tasks. Answers cite your team&apos;s records.
                </p>
                <section className="mt-2 flex flex-col gap-2">
                  <h3 className={LABEL_CLASS}>Try asking</h3>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => ask(suggestion)} className={CHIP_CLASS}>
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            ) : (
              <ol className="flex flex-col gap-7">
                {turns.map((turn) => (
                  <li key={turn.key} className="flex flex-col gap-4">
                    <p className="ml-auto max-w-[85%] rounded-[20px] rounded-br-md bg-purple-tint px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {turn.question}
                    </p>
                    <AnswerBlock
                      turn={turn}
                      elapsed={turn.status === "pending" ? elapsed : 0}
                      onAsk={ask}
                      onRetry={() => void run(turn.key, turn.question, chatId)}
                      onNavigate={close}
                    />
                  </li>
                ))}
              </ol>
            )}
            <div ref={bottom} />
          </div>

          <Composer pending={isPending} onSend={ask} autoFocus={open} />
        </DialogContent>
      </Dialog>
    </AskContext.Provider>
  );
}
