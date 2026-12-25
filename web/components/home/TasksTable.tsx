"use client";

import {
  Check,
  ChevronDown,
  ExternalLink,
  Film,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Phone,
  Search,
  SlidersHorizontal,
  StickyNote,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { FIELD_CLASS, HomeCard, IconTile, Pill, PlayerAvatar, SectionHeading } from "@/components/home/parts";
import { TaskDialog } from "@/components/home/TaskDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  usePlayers,
  useTasks,
  useUpdateTask,
  type Task,
  type TaskChanges,
  type TaskKind,
  type TaskStatus,
  type TaskView,
} from "@/lib/api";
import { PRIORITY_PILLS, shortDate, TASK_KIND_COLORS, TASK_STATUS_PILLS, taskStatusPill } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

const PREVIEW_ROWS = 5;
const ALL_ROWS = 200;

const VIEWS: { value: TaskView; label: string; coachOnly?: boolean }[] = [
  { value: "all", label: "All tasks" },
  { value: "mine", label: "My tasks", coachOnly: true },
  { value: "ai", label: "AI suggested", coachOnly: true },
  { value: "overdue", label: "Overdue" },
];

const KIND_ICONS: Record<TaskKind, { icon: LucideIcon; label: string }> = {
  message: { icon: MessageSquare, label: "Message" },
  call: { icon: Phone, label: "Call" },
  meeting: { icon: Users, label: "Meeting" },
  review: { icon: Film, label: "Review" },
  note: { icon: StickyNote, label: "Note" },
};

// The icon inside each tile: white on the two dark purples, --purple-strong on the lighter fills.
function kindTile(kind: TaskKind) {
  const background = TASK_KIND_COLORS[kind];
  const color = background === "--purple" || background === "--purple-strong" ? "--white" : "--purple-strong";
  return { background, color };
}

function relatedHref(related: Task["related"]): string | null {
  if (!related) return null;
  if (related.kind === "vod") return `${APP_ROOT}/vods/${related.id}`;
  if (related.opponent_id) return `${APP_ROOT}/opponents/${related.opponent_id}`;
  return null;
}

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
  const [status, setStatus] = useState<TaskStatus | "">("");
  const [playerId, setPlayerId] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [adding, setAdding] = useState(false);
  const q = useDebounced(search.trim(), 200);

  const tasks = useTasks({
    view,
    status,
    player_id: isCoach ? playerId : "",
    q,
    limit: expanded || taskCitationId ? ALL_ROWS : PREVIEW_ROWS,
  });
  const filtered = view !== "all" || status !== "" || playerId !== "" || q !== "";
  const views = VIEWS.filter((v) => isCoach || !v.coachOnly);

  useEffect(() => {
    if (!taskCitationId || !tasks.data) return;
    document.getElementById(`task-${taskCitationId}`)?.scrollIntoView({ block: "center" });
  }, [taskCitationId, tasks.data]);

  function clearFilters() {
    setView("all");
    setStatus("");
    setPlayerId("");
    setSearch("");
  }

  return (
    <section id="tasks" aria-labelledby="tasks-title" className="flex scroll-mt-6 flex-col gap-3">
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
        <label className="flex h-9 min-w-48 flex-1 items-center gap-2 rounded-full border border-separator bg-card px-3.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring sm:max-w-xs">
          <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Search tasks</span>
          <input
            type="search"
            value={search}
            placeholder="Search tasks or players"
            onChange={(e) => setSearch(e.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Status
            <select className={cn(FIELD_CLASS, "h-9 w-44 text-foreground")} value={status} onChange={(e) => setStatus(e.target.value as TaskStatus | "")}>
              <option value="">Any status</option>
              {(isCoach ? (["suggested", "scheduled", "in_progress", "completed"] as const) : (["scheduled", "in_progress", "completed"] as const)).map(
                (value) => (
                  <option key={value} value={value}>
                    {TASK_STATUS_PILLS[value].label}
                  </option>
                ),
              )}
            </select>
          </label>
          {isCoach && (
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Player
              <select className={cn(FIELD_CLASS, "h-9 w-44 text-foreground")} value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
                <option value="">Any player</option>
                {players.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ign}
                  </option>
                ))}
              </select>
            </label>
          )}
          {filtered && (
            <Button variant="ghost" size="sm" className="h-9 px-3" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      )}

      <HomeCard className="p-0">
        {tasks.isPending ? (
          <div role="status" className="flex flex-col gap-2 p-4">
            <span className="sr-only">Loading tasks</span>
            {[0, 1, 2].map((n) => (
              <Skeleton key={n} className="h-10 rounded-[12px]" />
            ))}
          </div>
        ) : tasks.isError ? (
          <p role="alert" className="p-5 text-sm text-purple-strong">
            Ryze couldn&apos;t load tasks. Try again in a moment.
          </p>
        ) : tasks.data.items.length === 0 ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-5 text-sm">
            {filtered ? (
              <>
                <span className="text-muted-foreground">No tasks match these filters.</span>
                <button type="button" className="text-purple underline-offset-4 hover:underline" onClick={clearFilters}>
                  Clear filters
                </button>
              </>
            ) : manage ? (
              <>
                <span className="text-muted-foreground">No tasks yet.</span>
                <button type="button" className="text-purple underline-offset-4 hover:underline" onClick={() => setAdding(true)}>
                  Add an action item
                </button>
              </>
            ) : (
              <span className="text-muted-foreground">No tasks yet. Your coach&apos;s action items for you show here.</span>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead>
                  <tr className="border-b border-separator text-left text-xs text-muted-foreground">
                    <th scope="col" className="w-10 py-3 pl-4 font-normal">
                      <span className="sr-only">Done</span>
                    </th>
                    <th scope="col" className="py-3 pr-3 font-normal">Task</th>
                    <th scope="col" className="py-3 pr-3 font-normal">Due date</th>
                    <th scope="col" className="py-3 pr-3 font-normal">Status</th>
                    <th scope="col" className="py-3 pr-3 font-normal">Related to</th>
                    <th scope="col" className="py-3 pr-3 font-normal">Player</th>
                    <th scope="col" className="py-3 pr-3 font-normal">Priority</th>
                    <th scope="col" className="py-3 pr-4 text-right font-normal">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.data.items.map((task) => (
                    <TaskRow key={task.id} task={task} isCoach={manage} readOnly={readOnly} onEdit={() => setEditing(task)} />
                  ))}
                </tbody>
              </table>
            </div>
            {(tasks.data.total > PREVIEW_ROWS || expanded) && (
              <div className="border-t border-separator px-4 py-3">
                <button
                  type="button"
                  className="text-sm text-purple underline-offset-4 hover:underline"
                  onClick={() => setExpanded((e) => !e)}
                >
                  {expanded ? "Show fewer" : `View all tasks (${tasks.data.total})`}
                </button>
              </div>
            )}
          </>
        )}
      </HomeCard>

      {manage && (
        <>
          <TaskDialog open={adding} onOpenChange={setAdding} />
          <TaskDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} task={editing ?? undefined} />
        </>
      )}
    </section>
  );
}

function TaskRow({
  task,
  isCoach,
  readOnly,
  onEdit,
}: {
  task: Task;
  isCoach: boolean;
  readOnly: boolean;
  onEdit: () => void;
}) {
  const update = useUpdateTask();
  const suggested = task.status === "suggested";
  const kind = KIND_ICONS[task.kind];
  const href = relatedHref(task.related);
  const statusPill = taskStatusPill(task);
  const done = task.status === "completed";

  function change(changes: TaskChanges, message?: string) {
    update.mutate(
      { id: task.id, changes },
      {
        onSuccess: () => message && toast.success(message),
        onError: () => toast.error("Ryze couldn't update the task. Try again."),
      },
    );
  }

  return (
    <tr id={`task-${task.id}`} tabIndex={-1} className="border-b border-separator last:border-b-0">
      <td className="py-2.5 pl-4 align-middle">
        <Checkbox
          checked={done}
          disabled={suggested || readOnly || update.isPending}
          aria-label={suggested ? `Approve "${task.text}" before marking it done` : `Mark "${task.text}" as done`}
          onCheckedChange={(checked) => change({ status: checked ? "completed" : "scheduled" })}
        />
      </td>
      <td className="py-2.5 pr-3">
        <div className="flex items-center gap-2.5">
          <IconTile icon={kind.icon} size="sm" {...kindTile(task.kind)} />
          <span className="sr-only">{kind.label}:</span>
          <span className={cn("max-w-72 truncate font-medium", done && "text-muted-foreground line-through")} title={task.text}>
            {task.text}
          </span>
        </div>
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground tabular-nums">
        {task.due_date ? shortDate(task.due_date) : "No date"}
      </td>
      <td className="py-2.5 pr-3">
        <Pill colors={statusPill}>{statusPill.label}</Pill>
      </td>
      <td className="max-w-44 py-2.5 pr-3">
        {task.related ? (
          href ? (
            <Link href={href} className="block truncate text-purple underline-offset-4 hover:underline">
              {task.related.label}
            </Link>
          ) : (
            <span className="block truncate text-muted-foreground">{task.related.label}</span>
          )
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
      </td>
      <td className="py-2.5 pr-3">
        {task.player ? (
          <span className="flex items-center gap-2 whitespace-nowrap">
            <PlayerAvatar player={task.player} />
            {task.player.ign}
          </span>
        ) : (
          <span className="text-muted-foreground">Whole team</span>
        )}
      </td>
      <td className="py-2.5 pr-3">
        <Pill colors={PRIORITY_PILLS[task.priority]}>{PRIORITY_PILLS[task.priority].label}</Pill>
      </td>
      <td className="py-2.5 pr-4">
        <div className="flex items-center justify-end gap-1">
          {suggested && isCoach ? (
            <>
              <Button size="sm" className="h-8 px-3" disabled={update.isPending} onClick={() => change({ status: "scheduled" }, "Task approved")}>
                <Check className="size-3.5" aria-hidden />
                Approve
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-3"
                disabled={update.isPending}
                onClick={() => change({ status: "dismissed" }, "Suggestion dismissed")}
              >
                <X className="size-3.5" aria-hidden />
                Dismiss
              </Button>
            </>
          ) : (
            <>
              {isCoach && (
                <Button variant="ghost" size="icon" aria-label={`Edit "${task.text}"`} onClick={onEdit}>
                  <Pencil className="size-4" strokeWidth={1.75} />
                </Button>
              )}
              {href ? (
                <Button variant="ghost" size="icon" aria-label={`Open ${task.related?.label}`} render={<Link href={href} />}>
                  <ExternalLink className="size-4" strokeWidth={1.75} />
                </Button>
              ) : (
                <Button variant="ghost" size="icon" aria-label="Nothing to open" disabled>
                  <ExternalLink className="size-4" strokeWidth={1.75} />
                </Button>
              )}
              {!readOnly && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="ghost" size="icon" aria-label={`More for "${task.text}"`} />}
                >
                  <MoreHorizontal className="size-4" strokeWidth={1.75} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {task.status !== "in_progress" && (
                    <DropdownMenuItem onClick={() => change({ status: "in_progress" })}>Mark in progress</DropdownMenuItem>
                  )}
                  {task.status !== "completed" && (
                    <DropdownMenuItem onClick={() => change({ status: "completed" })}>Mark completed</DropdownMenuItem>
                  )}
                  {task.status !== "scheduled" && (
                    <DropdownMenuItem onClick={() => change({ status: "scheduled" })}>Mark scheduled</DropdownMenuItem>
                  )}
                  {isCoach && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => change({ status: "dismissed" }, "Task removed")}>Remove task</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              )}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
