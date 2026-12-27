"use client";

import { Check, Play, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { SwipeActions, SwipeActionsRow, type SwipeAction } from "@/components/arc/swipe-actions/swipe-actions";
import { Pill } from "@/components/home/parts";
import { useUpdateTask, type Task, type TaskFilters, type TaskStatus } from "@/lib/api";
import { dueDate, staysListed, taskStatusPill } from "@/lib/home";
import { cn } from "@/lib/utils";

/**
 * Tasks to swipe: right finishes one (or approves a suggestion), left removes it. Players can't
 * remove tasks, so left marks one as started. Each row's menu has the same actions, for keyboards.
 */
export default function TaskList({
  tasks,
  filters,
  role,
  onEdit,
}: {
  tasks: Task[];
  filters: TaskFilters;
  /** Analysts only look */
  role: "coach" | "player" | "viewer";
  onEdit: (task: Task) => void;
}) {
  // Here, not in the row: a row is gone before its change has been saved
  const update = useUpdateTask();

  function move(task: Task, status: TaskStatus, message: string) {
    const save = (next: TaskStatus) => update.mutateAsync({ id: task.id, changes: { status: next } });
    const failed = () => toast.error("Ryze couldn't update the task. Try again.");
    save(status).then(() => {
      toast.success(message, { action: { label: "Undo", onClick: () => void save(task.status).catch(failed) } });
    }, failed);
  }

  function action(task: Task, status: TaskStatus, message: string, look: Pick<SwipeAction, "label" | "icon" | "tone">): SwipeAction {
    return { ...look, keepRow: staysListed(filters, status), onSelect: () => move(task, status, message) };
  }

  function leading(task: Task): SwipeAction[] {
    if (role === "viewer") return [];
    if (task.status === "suggested") return [action(task, "scheduled", "Task approved", { label: "Approve", icon: <Check />, tone: "accent" })];
    if (task.status === "completed") return [action(task, "scheduled", "Task reopened", { label: "Reopen", icon: <RotateCcw />, tone: "accent" })];
    return [action(task, "completed", "Task done", { label: "Done", icon: <Check />, tone: "accent" })];
  }

  function trailing(task: Task): SwipeAction[] {
    if (role === "coach") {
      const message = task.status === "suggested" ? "Suggestion removed" : "Task removed";
      return [action(task, "dismissed", message, { label: "Remove", icon: <Trash2 />, tone: "danger" })];
    }
    if (role === "viewer" || task.status === "completed") return [];
    return task.status === "in_progress"
      ? [action(task, "scheduled", "Marked as not started", { label: "Not started", icon: <RotateCcw /> })]
      : [action(task, "in_progress", "Marked as started", { label: "Started", icon: <Play /> })];
  }

  return (
    <SwipeActions label="Tasks" className="shadow-card">
      {tasks.map((task) => {
        const done = task.status === "completed";
        const pill = taskStatusPill(task);
        const about = [
          role !== "player" && (task.player?.ign ?? "Whole team"),
          task.due_date && `Due ${dueDate(task.due_date)}`,
        ].filter(Boolean);
        const text = cn("text-sm font-medium wrap-anywhere", done && "text-muted-foreground line-through");
        return (
          <SwipeActionsRow key={task.id} label={task.text} leading={leading(task)} trailing={trailing(task)}>
            <div id={`task-${task.id}`} tabIndex={-1} className="flex items-center gap-3 outline-none">
              <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                {role === "coach" ? (
                  <button
                    type="button"
                    title="Edit task"
                    onClick={() => onEdit(task)}
                    className={cn(text, "cursor-pointer rounded-[6px] text-left hover:text-purple-strong focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none")}
                  >
                    {task.text}
                  </button>
                ) : (
                  <span className={text}>{task.text}</span>
                )}
                {about.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{about.join(" · ")}</span>}
              </div>
              {/* Scheduled is the usual state, so it goes without saying */}
              {(task.status !== "scheduled" || task.overdue) && <Pill colors={pill}>{pill.label}</Pill>}
            </div>
          </SwipeActionsRow>
        );
      })}
    </SwipeActions>
  );
}
