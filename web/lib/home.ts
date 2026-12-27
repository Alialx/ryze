/**
 * Pure helpers for the Home page: greeting, summary line, change badges, and the colour
 * of each event type, task status and priority. No React, so node --test can run them.
 *
 * Colours are token names (see lib/tokens.css). Rule: white text or icons only on
 * --purple or --purple-strong; on any lighter purple or blue, use --purple-strong.
 */

export function timeOfDay(hour: number | null): string {
  if (hour === null) return "Hello";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "1 due today · 6 open action items · 3 to review", leaving out any part that is 0. */
export function summaryLine(counts: { due_today: number; open_action_items: number; to_review: number }): string {
  return [
    counts.due_today > 0 && `${counts.due_today} due today`,
    counts.open_action_items > 0 && plural(counts.open_action_items, "open action item", "open action items"),
    counts.to_review > 0 && `${counts.to_review} to review`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The change badge on a stat tile: "+10%", "−5%", or "+3" when there was nothing before. */
export function changeBadge(stat: { value: number; previous: number }): { text: string; negative: boolean } {
  const { value, previous } = stat;
  if (previous === 0) {
    return value === 0 ? { text: "No change", negative: false } : { text: `+${formatNumber(value)}`, negative: false };
  }
  const percent = Math.round(((value - previous) / previous) * 100);
  if (percent === 0) return { text: "No change", negative: false };
  return percent > 0 ? { text: `+${percent}%`, negative: false } : { text: `−${Math.abs(percent)}%`, negative: true };
}

export function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** At most `max` avatars, then "+N" for the rest. */
export function avatarStack<T>(people: T[], max = 5): { shown: T[]; more: number } {
  return { shown: people.slice(0, max), more: Math.max(0, people.length - max) };
}

const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** "10:00 am – 12:00 pm" in the viewer's time zone. */
export function timeRange(start: string, end: string): string {
  const format = (iso: string) => timeFormat.format(new Date(iso)).toLowerCase().replace(/ /g, " ");
  return `${format(start)} – ${format(end)}`;
}

export function startTime(iso: string): string {
  return timeFormat.format(new Date(iso)).toLowerCase().replace(/ /g, " ");
}

/** "Today", "Tomorrow" or "Mon 16" for a schedule group; today is the viewer's YYYY-MM-DD. */
export function dayLabel(iso: string, today: string): string {
  const date = new Date(iso);
  const key = localKey(date);
  if (key === today) return "Today";
  const tomorrow = new Date(`${today}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (key === localKey(tomorrow)) return "Tomorrow";
  return `${new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date)} ${date.getDate()}`;
}

function localKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Dec 13, 2026" for a YYYY-MM-DD date, without moving it across time zones. */
export function shortDate(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(year, month - 1, date),
  );
}

/** A task's due date: "Dec 13", with the year only when it isn't this year. */
export function dueDate(day: string, thisYear = new Date().getFullYear()): string {
  const text = shortDate(day);
  return Number(day.slice(0, 4)) === thisYear ? text.replace(/, \d+$/, "") : text;
}

/** Groups events by the viewer's day, in order, today first. */
export function groupByDay<T extends { starts_at: string }>(events: T[], today: string): { label: string; events: T[] }[] {
  const groups: { label: string; events: T[] }[] = [];
  for (const event of events) {
    const label = dayLabel(event.starts_at, today);
    const last = groups.at(-1);
    if (last?.label === label) last.events.push(event);
    else groups.push({ label, events: [event] });
  }
  return groups;
}

// Event types: the label is always written next to the time, so colour is never the only cue.
export const EVENT_TYPES = {
  scrim: { label: "Scrim", bar: "--purple" },
  match: { label: "Match", bar: "--purple-strong" },
  review: { label: "Review", bar: "--blue" },
  one_on_one: { label: "1:1", bar: "--purple-soft" },
  weekly_sync: { label: "Weekly sync", bar: "--blue-soft" },
} as const;

export type Pill = { background: string; text: string; border?: string };

export const TASK_STATUS_PILLS = {
  suggested: { label: "Suggested", background: "--brain-light", text: "--purple-strong" },
  scheduled: { label: "Scheduled", background: "--blue-tint", text: "--purple-strong" },
  in_progress: { label: "In progress", background: "--blue-soft", text: "--purple-strong" },
  completed: { label: "Completed", background: "--success-tint", text: "--success-text" },
  overdue: { label: "Overdue", background: "--danger-tint", text: "--danger-text" },
} as const;

export const PRIORITY_PILLS = {
  high: { label: "High", background: "--danger-tint", text: "--danger-text" },
  medium: { label: "Medium", background: "--blue-tint", text: "--purple-strong" },
  low: { label: "Low", background: "--bg", text: "--low-text", border: "--separator" },
} as const;

/** Whether a task with this status still belongs in a list with these filters. Mirrors GET /tasks. */
export function staysListed(filters: { view: string; status?: string; open_only?: boolean }, status: string): boolean {
  if (status === "dismissed") return false;
  if (filters.status && filters.status !== status) return false;
  if (filters.view === "ai") return status === "suggested";
  if (filters.view === "overdue") return status === "scheduled" || status === "in_progress";
  return !filters.open_only || status !== "completed";
}

/** The pill a task shows: Overdue wins over its stored status. */
export function taskStatusPill(task: { status: string; overdue: boolean }) {
  if (task.overdue) return TASK_STATUS_PILLS.overdue;
  return TASK_STATUS_PILLS[task.status as keyof typeof TASK_STATUS_PILLS] ?? TASK_STATUS_PILLS.scheduled;
}
