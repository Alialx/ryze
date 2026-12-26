/**
 * Reads an Ask Ryze question without any model: what kind of answer it needs and how to
 * search for it. Plain code with no server imports, so the browser can use it for hints.
 *
 * - help: a greeting or nothing to search for; answered with example questions
 * - tasks: about action items, due dates or task status; answered from the task list
 * - lookup: find what the team noted; answered with the matching records
 * - ai: asks Ryze to summarise, explain, compare or advise; the only kind sent to the model
 */

export const FOLDERS = ["scrims", "matches", "opponents", "players", "draft", "patch-notes", "vods"] as const;
export const TASK_STATUSES = ["suggested", "scheduled", "in_progress", "completed"] as const;
export const DUE_SCOPES = ["overdue", "today", "this_week", "upcoming"] as const;
export const KIND_HINTS = ["debrief", "scrim", "match", "vod"] as const;
export const RECORD_TYPES = ["insight", "action_item", "source"] as const;

export type QuestionKind = "help" | "tasks" | "lookup" | "ai";
export type Folder = (typeof FOLDERS)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type DueScope = (typeof DUE_SCOPES)[number];
export type KindHint = (typeof KIND_HINTS)[number];
export type RecordType = (typeof RECORD_TYPES)[number];

export interface QuestionPlan {
  kind: QuestionKind;
  /** Lowercase, single-spaced, without end punctuation: the cache uses it. */
  normalized: string;
  keywords: string[];
  folder: Folder | null;
  file_name: string | null;
  task_status: TaskStatus | null;
  due_scope: DueScope | null;
  latest: boolean;
  kind_hint: KindHint | null;
  record_types: RecordType[];
}

export const HELP_SUGGESTIONS = [
  "What did we note about Team Alpha?",
  "Show Player Jungle's action items",
  "Summarise the last debrief",
];

const MAX_KEYWORDS = 8;

// Words that ask for a written answer rather than a list of records.
const AI_PATTERN =
  /\b(summari[sz]e|summary|recap|why|explain|compare|comparison|versus|recommend\w*|suggest\w*|advice|advise|should|improve\w*|analy[sz]e|analysis|plan|prepare|prep|strategy|takeaways?|lessons?|patterns?|trends?|went wrong|go wrong|better|focus|key points?|overview|how (do|can|should|did|could|would)|what (went|worked))\b/;
// AI questions that need some interpretation: advice, explanations and comparisons.
const INTERPRET_PATTERN =
  /\b(why|explain|compare|comparison|versus|recommend\w*|suggest\w*|advice|advise|should|improve\w*|analy[sz]e|analysis|plan|prepare|prep|strategy|patterns?|trends?|better|focus|how (do|can|did|could|would))\b/;
const TASK_PATTERN =
  /\b(tasks?|action items?|to-?dos?|due|overdue|deadlines?|assigned|in progress|scheduled|completed|suggested)\b/;
const LATEST_PATTERN = /\b(last|latest|most recent|recent|newest|previous)\b/;
const GREETING_PATTERN =
  /^(hi|hello|hey|yo|thanks|thank you|help|test|what can you do|who are you|how does this work)( ryze)?$/;

const STOP_WORDS = new Set(
  (
    "a about action actions after all am an and any anything are as at be been before being by can could did do does " +
    "document documents doing done due file files find for from get give go going got had has have how i in info " +
    "insight insights into is it item items its just know last latest learn learned let list look me more most my " +
    "need new newest note noted notes of on or our out overdue please previous recent recently say scheduled see " +
    "should show so some source sources stuff summarise summarize summary recap task tasks team tell than that the " +
    "their them there these they thing things this those to today todo todos upcoming us was we week were what when " +
    "where which who why will with would you your ryze anything everything explain compare how ask went"
  ).split(" "),
);

/** Lowercase, straight quotes, one space, and no trailing punctuation. */
export function normalizeQuestion(question: string): string {
  return question
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .replace(/[?.!,;:\s]+$/, "")
    .trim();
}

/** Whether the question asks for advice, an explanation or a comparison, not just what was noted. */
export function wantsInterpretation(question: string): boolean {
  return INTERPRET_PATTERN.test(normalizeQuestion(question));
}

function detectFolder(text: string): Folder | null {
  if (/\bpatch[- ]notes?\b/.test(text)) return "patch-notes";
  return FOLDERS.find((name) => name !== "patch-notes" && new RegExp(`\\b${name}\\b`).test(text)) ?? null;
}

function detectKindHint(text: string): KindHint | null {
  if (/\bdebriefs?\b/.test(text)) return "debrief";
  if (/\bscrims?\b/.test(text)) return "scrim";
  if (/\bmatch(es)?\b/.test(text)) return "match";
  if (/\bvods?\b/.test(text)) return "vod";
  return null;
}

function detectTaskStatus(text: string): TaskStatus | null {
  if (text.includes("in progress")) return "in_progress";
  return TASK_STATUSES.find((status) => new RegExp(`\\b${status}\\b`).test(text)) ?? null;
}

function detectDueScope(text: string): DueScope | null {
  if (/\bthis week\b/.test(text)) return "this_week";
  if (/\boverdue\b|\blate tasks?\b/.test(text)) return "overdue";
  if (/\bdue today\b|\btoday\b/.test(text)) return "today";
  if (/\bupcoming\b|\bcoming up\b/.test(text)) return "upcoming";
  return null;
}

/**
 * followUp: the question is asked in a chat that already has turns. Then "why?" or "how do we
 * fix it?" is an AI question about what the chat was discussing, not a request for help.
 */
export function planQuestion(question: string, options: { followUp?: boolean } = {}): QuestionPlan {
  const normalized = normalizeQuestion(question);
  const quotedFile = question.match(/["“]([^"”]{1,200})["”]/)?.[1]?.trim() || null;
  const kindHint = detectKindHint(normalized);
  const latest = LATEST_PATTERN.test(normalized) && kindHint !== null;
  const folder = quotedFile || latest ? null : detectFolder(normalized);
  const taskStatus = detectTaskStatus(normalized);
  const dueScope = detectDueScope(normalized);
  const wantsTasks = TASK_PATTERN.test(normalized) || dueScope !== null;
  const wantsAi = AI_PATTERN.test(normalized);

  const excluded = new Set<string>([...STOP_WORDS, ...FOLDERS, "patch", "debrief", "debriefs"]);
  const keywords = [
    ...new Set(
      (normalized.replace(/"[^"]*"/g, " ").match(/[a-z0-9][a-z0-9'-]{1,63}/g) ?? [])
        .map((word) => word.replace(/'s$/, ""))
        .filter((word) => word.length > 1 && !excluded.has(word) && !AI_PATTERN.test(word)),
    ),
  ].slice(0, MAX_KEYWORDS);

  const hasScope = quotedFile !== null || folder !== null || latest || taskStatus !== null || dueScope !== null;
  let kind: QuestionKind;
  const nothingToSearch = keywords.length === 0 && !hasScope && !wantsTasks;
  if (GREETING_PATTERN.test(normalized) || (nothingToSearch && !(options.followUp && wantsAi))) kind = "help";
  else if (wantsAi) kind = "ai";
  else if (wantsTasks) kind = "tasks";
  else kind = "lookup";

  return {
    kind,
    normalized,
    keywords,
    folder,
    file_name: quotedFile,
    task_status: taskStatus,
    due_scope: dueScope,
    latest,
    kind_hint: latest ? kindHint : null,
    record_types: kind === "tasks" ? ["action_item"] : [...RECORD_TYPES],
  };
}

const LATEST_LABELS: Record<KindHint, string> = {
  debrief: "your latest debrief",
  scrim: "your latest scrim",
  match: "your latest match",
  vod: "your latest VOD",
};

/** A short line under "Ask Ryze: …" in the pill, saying how the question will be answered. */
export function questionHint(plan: QuestionPlan): string {
  const latest = plan.latest && plan.kind_hint ? LATEST_LABELS[plan.kind_hint] : null;
  switch (plan.kind) {
    case "help":
      return "Add a player, opponent, file or topic to search for";
    case "tasks":
      return "Instant answer from your tasks";
    case "lookup":
      return latest ? `Instant answer from ${latest}` : "Instant answer from your team's records";
    case "ai":
      return latest ? `AI answer from ${latest} · uses 1 AI question` : "AI answer · uses 1 AI question";
  }
}

/** What the panel says while an answer is on its way. */
export function progressMessage(kind: QuestionKind, elapsedMs: number): string {
  if (kind !== "ai" || elapsedMs < 1500) return "Finding team records";
  if (elapsedMs < 15_000) return "Writing the answer";
  return "Free AI models can be slow. Still working";
}

/** "google/gemma-4-26b-a4b-it:free" as "gemma-4-26b-a4b-it". */
export function modelLabel(model: string): string {
  return model.replace(/^[^/]+\//, "").replace(/:free$/, "");
}

const MODEL_NAMES: Record<string, string> = {
  "google/gemma-4-31b-it:free": "Gemma 4 31b",
  "google/gemma-4-26b-a4b-it:free": "Gemma 4 26b a4b",
  "z-ai/glm-5.3:free": "GLM 5.3",
  "nvidia/nemotron-3.5-super-vl:free": "Nemotron 3.5 super vl",
};

/** A model's plain name for the status card: "nvidia/nemotron-3.5-super-vl:free" as "Nemotron 3.5 super vl". */
export function modelDisplayName(model: string): string {
  const known = MODEL_NAMES[model];
  if (known) return known;
  const words = modelLabel(model).replace(/-it$/, "").replace(/-/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : model;
}
