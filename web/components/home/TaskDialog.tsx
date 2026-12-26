"use client";

import { useId, useState } from "react";
import { toast } from "sonner";

import { Field, FIELD_CLASS, SelectField } from "@/components/home/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ApiError,
  useAddTask,
  usePlayers,
  useUpdateTask,
  type Task,
  type TaskChanges,
  type TaskKind,
  type TaskPriority,
} from "@/lib/api";
import { PRIORITY_PILLS, TASK_STATUS_PILLS } from "@/lib/home";

const KIND_LABELS: Record<TaskKind, string> = {
  message: "Message",
  call: "Call",
  meeting: "Meeting",
  review: "Review",
  note: "Note",
};
const EDITABLE_STATUSES = ["scheduled", "in_progress", "completed"] as const;

/** Adds an action item, or edits one when task is given. Coaches only. */
export function TaskDialog({
  open,
  onOpenChange,
  task,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto p-6 sm:max-w-lg">
        {/* Remounts per task, so the fields start from the task being edited */}
        {open && <TaskForm key={task?.id ?? "new"} task={task} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({ task, onDone }: { task?: Task; onDone: () => void }) {
  const id = useId();
  const players = usePlayers();
  const addTask = useAddTask();
  const updateTask = useUpdateTask();
  const [text, setText] = useState(task?.text ?? "");
  const [playerId, setPlayerId] = useState(task?.player?.id ?? "");
  const [dueDate, setDueDate] = useState(task?.due_date ?? "");
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "medium");
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? "note");
  const [status, setStatus] = useState(task?.status ?? "scheduled");
  const [error, setError] = useState<string | null>(null);
  const pending = addTask.isPending || updateTask.isPending;

  function failed(failure: Error) {
    setError(failure instanceof ApiError && failure.detail ? failure.detail : "Ryze couldn't save the task");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const fields = { text: text.trim(), player_id: playerId || null, due_date: dueDate || null, priority, kind };
    if (!task) {
      addTask.mutate(fields, {
        onSuccess: () => {
          toast.success("Action item added");
          onDone();
        },
        onError: failed,
      });
      return;
    }
    const changes: TaskChanges = { ...fields };
    if (task.status !== "suggested" && status !== task.status) changes.status = status as TaskChanges["status"];
    updateTask.mutate({ id: task.id, changes }, { onSuccess: onDone, onError: failed });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{task ? "Edit task" : "Add action item"}</DialogTitle>
        <DialogDescription>{task ? "Changes show for the player straight away." : "Assign a task to a player or the whole team."}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Task" htmlFor={`${id}-text`} className="col-span-2">
          <input
            id={`${id}-text`}
            required
            maxLength={500}
            className={FIELD_CLASS}
            value={text}
            placeholder="Review two lane trades from G2"
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <Field label="Player" htmlFor={`${id}-player`}>
          <SelectField id={`${id}-player`} value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
            <option value="">Whole team</option>
            {players.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.ign}
              </option>
            ))}
          </SelectField>
        </Field>
        <Field label="Due date" htmlFor={`${id}-due`}>
          <input id={`${id}-due`} type="date" className={FIELD_CLASS} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Priority" htmlFor={`${id}-priority`}>
          <SelectField id={`${id}-priority`} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
            {Object.entries(PRIORITY_PILLS).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
        </Field>
        <Field label="Type" htmlFor={`${id}-kind`}>
          <SelectField id={`${id}-kind`} value={kind} onChange={(e) => setKind(e.target.value as TaskKind)}>
            {Object.entries(KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
        </Field>
        {task && task.status !== "suggested" && (
          <Field label="Status" htmlFor={`${id}-status`} className="col-span-2">
            <SelectField id={`${id}-status`} value={status} onChange={(e) => setStatus(e.target.value as Task["status"])}>
              {EDITABLE_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {TASK_STATUS_PILLS[value].label}
                </option>
              ))}
            </SelectField>
          </Field>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      <DialogFooter className="-mx-6 -mb-6 px-6">
        <Button type="button" size="lg" variant="outline" className="px-4" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" className="px-4" disabled={pending}>
          {task ? "Save" : "Add action item"}
        </Button>
      </DialogFooter>
    </form>
  );
}
