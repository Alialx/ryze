"use client";

import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { HomeCard, SectionHeading } from "@/components/home/parts";
import { TaskDialog } from "@/components/home/TaskDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayers, useTasks, type Task, type TaskFilters, type TaskStatus, type TaskView } from "@/lib/api";
import { BARE_FIELD_CLASS, FIELD_BOX_CLASS } from "@/lib/fields";
import { TASK_STATUS_PILLS } from "@/lib/home";
import { linkedTasks } from "@/lib/insights";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

// Loaded apart from the page, so Home doesn't wait for its animation library
const TaskList = lazy(() => import("@/components/home/TaskList"));

const PREVIEW_ROWS = 5;
const ALL_ROWS = 200;

const VIEWS: { value: TaskView; label: string; coachOnly?: boolean }[] = [
  { value: "all", label: "All tasks" },
  { value: "mine", label: "My tasks", coachOnly: true },
  { value: "ai", label: "AI suggested", coachOnly: true },
  { value: "overdue", label: "Overdue" },
];

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const PILL_BUTTON =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-separator bg-card px-3.5 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none";

function subscribeToHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function getLocationHash() {
  return window.location.hash;
}

function getServerLocationHash() {
  return "";
}

/** Action items and AI-suggested to-dos, with filters. Players see only theirs; analysts see all, read-only. */
export function TasksTable() {
  const { staffView: isCoach, manage } = useMemberRole();
  const hash = useSyncExternalStore(subscribeToHash, getLocationHash, getServerLocationHash);
  const taskCitationId = hash.startsWith("#task-") ? hash.slice("#task-".length) : null;
  // Players move their own tasks along; analysts can't change tasks (api/app/routers/tasks.py).
  const readOnly = isCoach && !manage;
  const players = usePlayers();
  const [view, setView] = useState<TaskView>("all");
  const [showFilters, setShowFilters] = useState(false);
  const id = useId();
  const [status, setStatus] = useState<TaskStatus | "">("");
  const [playerId, setPlayerId] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [adding, setAdding] = useState(false);
  const q = useDebounced(search.trim(), 200);

  // A link from the Insights page shows everyone's tasks, or one player's
  const linked = linkedTasks(hash);
  const [appliedHash, setAppliedHash] = useState("");
  if (hash !== appliedHash) {
    setAppliedHash(hash);
    if (linked !== null) {
      setView("all");
      setStatus("");
      setSearch("");
      setPlayerId(linked);
      setShowFilters(linked !== "");
      setExpanded(true);
    }
  }

  const filters: TaskFilters = {
    view,
    status,
    player_id: isCoach ? playerId : "",
    q,
    // A finished task is swiped away; the Completed filter, or a link to it, still shows it
    open_only: status === "" && !taskCitationId,
    limit: expanded || taskCitationId ? ALL_ROWS : PREVIEW_ROWS,
  };
  const tasks = useTasks(filters);
  const filtered = view !== "all" || status !== "" || playerId !== "" || q !== "";
  const views = VIEWS.filter((v) => isCoach || !v.coachOnly);

  useEffect(() => {
    if (!taskCitationId || !tasks.data) return;
    // The list may still be loading, so look for the task for a few seconds
    let tries = 0;
    const timer = setInterval(() => {
      const row = document.getElementById(`task-${taskCitationId}`);
      row?.scrollIntoView({ block: "center" });
      if (row || ++tries > 20) clearInterval(timer);
    }, 200);
    return () => clearInterval(timer);
  }, [taskCitationId, tasks.data]);

  // Once per link, when its tasks are in: later refreshes leave the page where it is
  const section = useRef<HTMLElement>(null);
  const scrolledTo = useRef("");
  useEffect(() => {
    if (linked === null || !tasks.data || scrolledTo.current === hash) return;
    scrolledTo.current = hash;
    section.current?.scrollIntoView({ block: "start" });
  }, [hash, linked, tasks.data]);

  function clearFilters() {
    setView("all");
    setStatus("");
    setPlayerId("");
    setSearch("");
  }

  return (
    <section ref={section} id="tasks" aria-labelledby="tasks-title" className="flex scroll-mt-24 flex-col gap-3">
      <SectionHeading id="tasks-title">{isCoach ? "Tasks" : "My tasks"}</SectionHeading>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={PILL_BUTTON} aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
          <SlidersHorizontal className="size-4" strokeWidth={1.75} aria-hidden />
          {showFilters ? "Hide filters" : "Show filters"}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className={PILL_BUTTON}>
            {views.find((v) => v.value === view)?.label}
            <ChevronDown className="size-4" strokeWidth={1.75} aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuRadioGroup value={view} onValueChange={(value) => setView(value as TaskView)}>
              {views.map((v) => (
                <DropdownMenuRadioItem key={v.value} value={v.value}>
                  {v.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <label className={cn(FIELD_BOX_CLASS, "flex h-9 min-w-48 flex-1 items-center gap-2 rounded-full px-3.5 sm:max-w-xs")}>
          <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Search tasks</span>
          <input
            type="search"
            value={search}
            placeholder={isCoach ? "Search tasks or players" : "Search tasks"}
            onChange={(e) => setSearch(e.target.value)}
            className={cn(BARE_FIELD_CLASS, "h-full")}
          />
        </label>
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-status`} className="text-xs font-medium text-muted-foreground">
              Status
            </label>
            <Select
              id={`${id}-status`}
              className="w-44"
              value={status}
              options={[
                { value: "", label: "Any status" },
                ...(isCoach ? (["suggested", "scheduled", "in_progress", "completed"] as const) : (["scheduled", "in_progress", "completed"] as const)).map(
                  (value) => ({ value, label: TASK_STATUS_PILLS[value].label }),
                ),
              ]}
              onChange={setStatus}
            />
          </div>
          {isCoach && (
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-player`} className="text-xs font-medium text-muted-foreground">
                Player
              </label>
              <Select
                id={`${id}-player`}
                className="w-44"
                value={playerId}
                options={[{ value: "", label: "Any player" }, ...(players.data ?? []).map((p) => ({ value: p.id, label: p.ign }))]}
                onChange={setPlayerId}
              />
            </div>
          )}
          {filtered && (
            <Button variant="ghost" size="sm" className="h-9 px-3" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      )}

      {!readOnly && !!tasks.data?.items.length && (
        <p className="text-xs text-muted-foreground">
          {manage ? "Swipe right to finish or approve a task, left to remove it" : "Swipe right when a task is done, left when you've started it"}
        </p>
      )}

      {tasks.isPending ? (
        <TasksSkeleton />
      ) : tasks.isError ? (
        <HomeCard>
          <p role="alert" className="text-sm text-purple-strong">
            Ryze couldn&apos;t load tasks. Try again in a moment.
          </p>
        </HomeCard>
      ) : tasks.data.items.length === 0 ? (
        <HomeCard className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          {filtered ? (
            <>
              <span className="text-muted-foreground">No tasks match these filters.</span>
              <button type="button" className="text-purple underline-offset-4 hover:underline" onClick={clearFilters}>
                Clear filters
              </button>
            </>
          ) : manage ? (
            <>
              <span className="text-muted-foreground">No open tasks.</span>
              <button type="button" className="text-purple underline-offset-4 hover:underline" onClick={() => setAdding(true)}>
                Add an action item
              </button>
            </>
          ) : (
            <span className="text-muted-foreground">
              {isCoach ? "No open tasks." : "No open tasks. Your coach's action items for you show here."}
            </span>
          )}
        </HomeCard>
      ) : (
        <Suspense fallback={<TasksSkeleton />}>
          <TaskList tasks={tasks.data.items} filters={filters} role={manage ? "coach" : isCoach ? "viewer" : "player"} onEdit={setEditing} />
          {(tasks.data.total > PREVIEW_ROWS || expanded) && (
            <button
              type="button"
              className="self-start px-1 text-sm text-purple underline-offset-4 hover:underline"
              onClick={() => setExpanded((e) => !e)}
            >
              {expanded ? "Show fewer" : `View all tasks (${tasks.data.total})`}
            </button>
          )}
        </Suspense>
      )}

      {manage && (
        <>
          <TaskDialog open={adding} onOpenChange={setAdding} />
          <TaskDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} task={editing ?? undefined} />
        </>
      )}
    </section>
  );
}

function TasksSkeleton() {
  return (
    <HomeCard role="status" className="flex flex-col gap-2 p-4">
      <span className="sr-only">Loading tasks</span>
      {[0, 1, 2].map((n) => (
        <Skeleton key={n} className="h-12 rounded-[12px]" />
      ))}
    </HomeCard>
  );
}
