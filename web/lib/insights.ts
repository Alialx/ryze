/** Labels and grouping for insight cards. The lists match PHASES and TOPICS in api/app/models.py. */

export const PHASE_LABELS = {
  draft: "Draft",
  early: "Early game",
  mid: "Mid game",
  late: "Late game",
} as const;

export const TOPIC_LABELS = {
  laning: "Laning",
  vision: "Vision",
  objectives: "Objectives",
  teamfight: "Teamfight",
  rotation: "Rotation",
  draft: "Draft",
  communication: "Communication",
  mental: "Mental",
} as const;

export type InsightPhase = keyof typeof PHASE_LABELS;
export type InsightTopic = keyof typeof TOPIC_LABELS;

export const TOPIC_OPTIONS = Object.entries(TOPIC_LABELS).map(([value, label]) => ({ value: value as InsightTopic, label }));
export const PHASE_OPTIONS = Object.entries(PHASE_LABELS).map(([value, label]) => ({ value: value as InsightPhase, label }));

/** How many insights are about each topic, the most common first. Topics with none are left out. */
export function topicCounts(insights: readonly { topic: InsightTopic | null }[]): { label: string; count: number }[] {
  return TOPIC_OPTIONS.map(({ value, label }) => ({ label, count: insights.filter(({ topic }) => topic === value).length }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
}

/** What Suggest asks Ryze about a card. The card itself is sent along by id. */
export function suggestQuestion(insight: { summary: string | null; text: string }): string {
  const about = (insight.summary ?? insight.text).trim().replace(/[.!?\s]+$/, "");
  return `What should we do about this insight: ${about.length > 200 ? `${about.slice(0, 199).trimEnd()}…` : about}?`;
}

/** Where a player's action items open on Home, or everyone's. TasksTable reads these. */
export const ALL_TASKS_HASH = "#tasks-all";
const PLAYER_TASKS_HASH = "#tasks-player-";
export const playerTasksHash = (playerId: string) => `${PLAYER_TASKS_HASH}${playerId}`;

/** The list a link to Home's tasks asks for: a player's id, "" for everyone, or null for no such link. */
export function linkedTasks(hash: string): string | null {
  if (hash === ALL_TASKS_HASH) return "";
  return hash.startsWith(PLAYER_TASKS_HASH) ? hash.slice(PLAYER_TASKS_HASH.length) : null;
}

export interface TaskProgress {
  open: number;
  /** Counted in open too */
  overdue: number;
  done: number;
}

/** Action items per player id. Suggestions wait for a coach, and team-wide tasks have no player, so both are left out. */
export function taskProgress(
  tasks: readonly { status: string; overdue: boolean; player: { id: string } | null }[],
): Map<string, TaskProgress> {
  const progress = new Map<string, TaskProgress>();
  for (const { status, overdue, player } of tasks) {
    if (!player || status === "suggested") continue;
    const counts = progress.get(player.id) ?? { open: 0, overdue: 0, done: 0 };
    if (status === "completed") counts.done += 1;
    else counts.open += 1;
    if (overdue) counts.overdue += 1;
    progress.set(player.id, counts);
  }
  return progress;
}

/**
 * Prep notes: approved cards grouped by topic, the topic with the most first, at most `perTopic` each.
 * Suggestions are left out, because no coach has checked them yet.
 */
export function prepNotes<T extends { status: string; topic: InsightTopic | null }>(
  insights: readonly T[],
  perTopic = 3,
): { label: string; total: number; notes: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const insight of insights) {
    if (insight.status !== "approved") continue;
    const label = insight.topic ? TOPIC_LABELS[insight.topic] : "Other";
    groups.set(label, [...(groups.get(label) ?? []), insight]);
  }
  return [...groups]
    .map(([label, notes]) => ({ label, total: notes.length, notes: notes.slice(0, perTopic) }))
    .sort((a, b) => b.total - a.total);
}
