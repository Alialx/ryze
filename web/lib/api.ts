/**
 * Typed client for the Ryze API, with TanStack Query hooks.
 * Base URL comes from NEXT_PUBLIC_API_URL (web/.env.local), default http://localhost:8000.
 */
import {
  keepPreviousData,
  useMutation,
  useQuery as useTanstackQuery,
  useQueryClient,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { staysListed } from "@/lib/home";
import { ACCESS_PATH } from "@/lib/nav";
import type { Canvas, CanvasSummary, DrawingChanges, NewShape, Point, Shape } from "@/lib/drawing";
import type { ChampionList, Draft, DraftChanges, DraftContext, DraftSummary, NewTeamComp, TeamComp } from "@/lib/drafting";
import type { Patch, PatchList } from "@/lib/patches";
import type { InsightPhase, InsightTopic } from "@/lib/insights";
import type { InviteRole, MemberRole } from "@/lib/roles";
import { responseData } from "@/lib/api-response";
import { authHeaders, getAccessToken, isSessionConfirmed, markSignedOut } from "@/lib/session";
import type { SourceKind, UploadedPart } from "@/lib/uploads";

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type Role = "top" | "jungle" | "mid" | "bot" | "support";

export interface Player {
  id: string;
  ign: string;
  role: Role;
}

export interface Opponent {
  id: string;
  name: string;
  region: string | null;
}

export interface StorageUsage {
  backend: "local" | "r2";
  used_bytes: number;
  limit_bytes: number;
  warning: boolean;
}

export interface Team {
  id: string;
  name: string;
  /** A signed URL, or null for the initials fallback */
  logo_url: string | null;
}

export interface Me {
  user_id: string;
  team: Team;
  role: MemberRole;
  display_name: string;
  /** A placeholder's static path or a signed URL */
  avatar_url: string | null;
  /** A player's roster entry */
  player: Player | null;
  tour_done: boolean;
  /** Head coaches may look at the app as another role */
  can_view_as: boolean;
  /** Set while they do; the rest is then that role's demo teammate */
  view_as: InviteRole | null;
}

export interface TeamMember {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  role: MemberRole;
  /** A demo teammate, for viewing as another role */
  is_demo: boolean;
}

export interface Invite {
  role: InviteRole;
  url: string;
  expires_at: string;
}

export interface InvitePreview {
  team_name: string;
  logo_url: string | null;
  role: InviteRole;
  /** Player links only: the roster, with entries already linked to a member marked taken */
  players: (Player & { taken: boolean })[] | null;
  already_member: boolean;
}

/** A profile picture: one of the placeholders, or an uploaded file. */
export type AvatarChoice = { path: string } | { file: File };

export interface ProfileInput {
  display_name: string;
  avatar: AvatarChoice;
}

export interface SearchResults {
  players: Player[];
  opponents: Opponent[];
  sources: { id: string; kind: string; filename: string; title: string | null }[];
  insights: { id: string; source_id: string; source_kind: string; summary: string; text: string; vod_seconds: number | null }[];
  // Missing from an API that hasn't been updated yet
  drawings?: { id: string; vod_id: string; seconds: number; name: string }[];
  boards?: { id: string; name: string }[];
}

export interface Citation {
  citation_id: string;
  kind: "source" | "action_item";
  insight_id: string | null;
  action_item_id: string | null;
  source_id: string | null;
  source_kind: string | null;
  label: string;
  vod_seconds: number | null;
}

export interface AskClaim {
  basis: "fact" | "inference";
  statement: string;
  citations: Citation[];
}

export interface AiQuota {
  used: number;
  limit: number;
  remaining: number;
  resets_at: string;
}

export interface AskAnswer {
  /** A short lead line above the claims, or the whole answer when there are none */
  answer: string;
  insufficient_evidence: boolean;
  claims: AskClaim[];
  citations: Citation[];
  /** model: written by the AI model; records: the matching records, no model; cache: a recent model answer */
  answered_by: "model" | "records" | "cache" | "help";
  model: string | null;
  notice: "ai_limit_reached" | "weak_match" | null;
  ai_quota: AiQuota | null;
  suggestions: string[];
  /** The chat this answer was saved to; sent with the next question to follow on from it */
  chat_id: string | null;
}

/** A saved answer: everything the panel shows, without the chat id or quota */
export type SavedAskAnswer = Omit<AskAnswer, "chat_id" | "ai_quota">;

export interface AskTurn {
  id: string;
  chat_id: string;
  question: string;
  kind: "help" | "tasks" | "lookup" | "ai";
  answer: SavedAskAnswer;
  created_at: string;
}

/** The member's latest Ask Ryze chat, oldest turn first */
export interface AskChat {
  chat_id: string | null;
  turns: AskTurn[];
}

export interface AskProviderStatus {
  /** Null for members who don't see provider details (analysts and players) */
  mode: "stub" | "openrouter" | null;
  /** The main model, then its fallbacks; empty for analysts and players */
  models: string[];
  /** Requests made today with the team's OpenRouter key; coaches only */
  requests_today: { used: number; limit: number; remaining: number } | null;
  /** This member's AI questions today; null when no limit applies */
  ai_questions: AiQuota | null;
  checked_at: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The API's own explanation, when it sent one that can be shown to the user */
    public detail?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * A request with the sign-in headers. Throws ApiError unless the response is ok.
 * Public requests (invite previews) may go without a session and never redirect.
 */
export async function apiRequest(path: string, init?: RequestInit, { isPublic = false } = {}): Promise<Response> {
  const token = await getAccessToken();
  if (!token && !isSessionConfirmed() && !isPublic) {
    // The app renders before RequireSession has checked the session. Without one, fail
    // quietly: RequireSession sends the visitor to the access screen, with no
    // "session ended" notice, since there never was one.
    throw new ApiError(401, `${init?.method ?? "GET"} ${path} needs a session`);
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      // Joining a team is about who is signed in, whatever role they are viewing as
      ...authHeaders(token, !isPublic),
      ...init?.headers,
    },
  });
  if (response.status === 401 && !isPublic) {
    // Signed out, or signed in without a team: an access code fixes both.
    markSignedOut();
    window.location.assign(ACCESS_PATH);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : undefined;
    throw new ApiError(response.status, `${init?.method ?? "GET"} ${path} failed with ${response.status}`, detail);
  }
  return response;
}

export async function apiFetch<T>(path: string, init?: RequestInit, options?: { isPublic?: boolean }): Promise<T> {
  return responseData<T>(await apiRequest(path, init, options));
}

function profileForm(profile: ProfileInput): FormData {
  const form = new FormData();
  form.set("display_name", profile.display_name);
  if ("file" in profile.avatar) form.set("avatar_file", profile.avatar.file);
  else form.set("avatar_path", profile.avatar.path);
  return form;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function postAsk(question: string, chatId: string | null, insightId?: string): Promise<AskAnswer> {
  const token = await getAccessToken();
  if (!token && !isSessionConfirmed()) throw new ApiError(401, "POST /api/ask needs a session");
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...authHeaders(token),
    },
    body: JSON.stringify({ question, chat_id: chatId, ...(insightId && { insight_id: insightId }) }),
  });
  if (response.status === 401) {
    markSignedOut();
    window.location.assign(ACCESS_PATH);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : undefined;
    throw new ApiError(response.status, `POST /api/ask failed with ${response.status}`, detail);
  }
  return responseData<AskAnswer>(response);
}

async function getAskStatus(): Promise<AskProviderStatus> {
  const token = await getAccessToken();
  if (!token && !isSessionConfirmed()) throw new ApiError(401, "GET /api/ask needs a session");
  const response = await fetch("/api/ask", {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...authHeaders(token),
    },
    cache: "no-store",
  });
  if (response.status === 401) {
    markSignedOut();
    window.location.assign(ACCESS_PATH);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : undefined;
    throw new ApiError(response.status, `GET /api/ask failed with ${response.status}`, detail);
  }
  return responseData<AskProviderStatus>(response);
}

/** Drawings on VOD frames, or blank boards: also the start of their API paths. */
export type CanvasKind = "drawings" | "boards";

export interface Vod {
  id: string;
  title: string | null;
  filename: string;
  description: string | null;
  duration_seconds: number | null;
  tags: string[];
  created_at: string;
  /** Saved drawings, listed as Notes on the VOD's page */
  drawing_count: number;
  /** Made once by the API; empty until then, or when the video can't be read */
  thumbnail_url: string | null;
}

export type SourceStatus = "uploading" | "queued" | "processing" | "ready" | "stored" | "failed";

export interface UploadMetadata {
  title: string;
  description: string | null;
  tags: string[];
}

export interface Source {
  id: string;
  kind: SourceKind;
  filename: string;
  title: string | null;
  description: string | null;
  tags: string[];
  mime: string | null;
  size_bytes: number | null;
  status: SourceStatus;
  stage: string | null;
  error: string | null;
  duration_seconds: number | null;
  player_id: string | null;
  created_at: string;
}

/** An insight card, as listed with its file. */
export interface Insight {
  id: string;
  source_id: string;
  text: string;
  summary: string | null;
  player_ids: string[];
  opponent_id: string | null;
  phase: InsightPhase | null;
  topic: InsightTopic | null;
  vod_seconds: number | null;
  author: "ai" | "human";
  status: "suggested" | "approved";
  visibility: "team" | "staff_only";
  created_at: string;
}

export interface InsightCard extends Insight {
  source_kind: SourceKind;
  source_name: string;
}

export interface InsightFilters {
  player_id?: string;
  opponent_id?: string;
  source_id?: string;
  topic?: string;
  status?: Insight["status"];
  limit?: number;
}

export type InsightChanges = Partial<
  Pick<Insight, "text" | "summary" | "player_ids" | "opponent_id" | "phase" | "topic" | "status">
>;

export interface SourceFilters {
  /** Any of these kinds */
  kind?: SourceKind[];
  player_id?: string;
  opponent_id?: string;
  topic?: string;
}

export interface SourceDetail extends Source {
  transcript: { text: string; segments: { start: number; end: number; text: string }[] } | null;
  insights: Insight[];
  event: { id: string; title: string; starts_at: string } | null;
  /** Other files from the same event */
  linked: Source[];
}

export interface UploadInit {
  /** For a duplicate, source is the existing one and there is nothing to upload. */
  duplicate: boolean;
  source: Source;
  upload_id: string | null;
  part_size: number | null;
  parts: { part_number: number; url: string }[];
}

/** The live progress stream of a source (Server-Sent Events), read with fetch for the sign-in headers. */
export function openProgressStream(sourceId: string, signal: AbortSignal): Promise<Response> {
  return apiRequest(`/sources/${sourceId}/progress`, { signal, headers: { Accept: "text/event-stream" } });
}

export type EventType = "scrim" | "match" | "review" | "one_on_one" | "weekly_sync";

export interface CalendarEvent {
  id: string;
  type: EventType;
  title: string;
  starts_at: string;
  ends_at: string;
  meeting_url: string | null;
  opponent: Opponent | null;
  participants: Player[];
}

export interface Calendar {
  connected: boolean;
  up_next: CalendarEvent | null;
  events: CalendarEvent[];
}

export interface NewEvent {
  type: EventType;
  title: string;
  starts_at: string;
  ends_at: string;
  opponent_id?: string | null;
  meeting_url?: string | null;
  participant_player_ids?: string[];
}

export interface BriefInsight {
  id: string;
  source_id: string;
  source_kind: string;
  summary: string;
  text: string;
  vod_seconds: number | null;
}

export interface EventBrief {
  event: CalendarEvent;
  about: string;
  insights: BriefInsight[];
}

export type TaskStatus = "suggested" | "scheduled" | "in_progress" | "completed" | "dismissed";
export type TaskPriority = "high" | "medium" | "low";
export type TaskKind = "message" | "call" | "meeting" | "review" | "note";
export type TaskView = "all" | "mine" | "ai" | "overdue";

export interface Task {
  id: string;
  text: string;
  kind: TaskKind;
  source: "coach" | "ai";
  status: TaskStatus;
  overdue: boolean;
  priority: TaskPriority;
  due_date: string | null;
  player: Player | null;
  related: { kind: "event" | "opponent" | "vod" | "file"; id: string; label: string; opponent_id: string | null } | null;
  insight_id: string | null;
  created_at: string;
}

export interface TaskList {
  items: Task[];
  total: number;
}

export interface TaskFilters {
  view: TaskView;
  status?: TaskStatus | "";
  /** Leaves out completed tasks */
  open_only?: boolean;
  player_id?: string;
  q?: string;
  limit?: number;
}

export interface NewTask {
  text: string;
  player_id?: string | null;
  due_date?: string | null;
  priority: TaskPriority;
  kind: TaskKind;
}

export type TaskChanges = Partial<Pick<Task, "text" | "due_date" | "priority" | "kind">> & {
  status?: TaskStatus;
  player_id?: string | null;
};

export interface Stat {
  value: number;
  previous: number;
}

export interface HomeStats {
  counts: { due_today: number; open_action_items: number; to_review: number };
  snapshot: { vod_hours: Stat; insights_this_week: Stat; patch_changes: (Stat & { label: string }) | null } | null;
  for_you: BriefInsight[] | null;
  highlights: { title: string; date: string; source_id: string; takeaways: string[] } | null;
  latest_vod_id: string | null;
}

/** The browser's own date, as YYYY-MM-DD, so "due today" and "overdue" follow the user's day. */
export function localDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function startOfToday(): string {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return start.toISOString();
}

function query(params: Record<string, string | number | boolean | string[] | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item) => search.append(key, item));
    else if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  return search.toString();
}

function sendJson<T>(method: "PATCH" | "POST", path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export const api = {
  players: () => apiFetch<Player[]>("/players"),
  opponents: () => apiFetch<Opponent[]>("/opponents"),
  storageUsage: () => apiFetch<StorageUsage>("/storage/usage"),
  me: () => apiFetch<Me>("/me"),
  search: (q: string) => apiFetch<SearchResults>(`/search?q=${encodeURIComponent(q)}`),
  ask: ({ question, chatId, insightId }: { question: string; chatId: string | null; insightId?: string }) =>
    postAsk(question, chatId, insightId),
  askChat: () => apiFetch<AskChat>("/ask/chat"),
  askStatus: () => getAskStatus(),
  initUpload: (body: { filename: string; size_bytes: number; mime: string; quick_hash: string } & UploadMetadata) =>
    postJson<UploadInit>("/uploads/init", body),
  completeUpload: (sourceId: string, parts: UploadedPart[], process: boolean) =>
    postJson<Source>("/uploads/complete", { source_id: sourceId, parts, process }),
  abortUpload: (sourceId: string) => postJson<Source>("/uploads/abort", { source_id: sourceId }),
  processSource: (sourceId: string) => apiFetch<Source>(`/sources/${sourceId}/process`, { method: "POST" }),
  sources: (filters: SourceFilters) => apiFetch<Source[]>(`/sources?${query({ ...filters })}`),
  source: (id: string) => apiFetch<SourceDetail>(`/sources/${encodeURIComponent(id)}`),
  insights: (filters: InsightFilters) => apiFetch<InsightCard[]>(`/insights?${query({ ...filters })}`),
  /** Only the fields given are changed. */
  updateInsight: (id: string, changes: InsightChanges) => sendJson<InsightCard>("PATCH", `/insights/${id}`, changes),
  homeStats: () => apiFetch<HomeStats>(`/stats/home?${query({ today: localDate() })}`),
  patches: () => apiFetch<PatchList>("/patches"),
  patch: (version: string) => apiFetch<Patch>(`/patches/${encodeURIComponent(version)}`),
  calendar: () => apiFetch<Calendar>(`/calendar/upcoming?${query({ start: startOfToday(), days: 7 })}`),
  addEvent: (body: NewEvent) => sendJson<CalendarEvent>("POST", "/events", body),
  eventBrief: (id: string) => apiFetch<EventBrief>(`/events/${id}/brief`),
  tasks: (filters: TaskFilters) => apiFetch<TaskList>(`/tasks?${query({ ...filters, today: localDate() })}`),
  addTask: (body: NewTask) => sendJson<Task>("POST", "/tasks", body),
  updateTask: (id: string, changes: TaskChanges) =>
    sendJson<Task>("PATCH", `/tasks/${id}?${query({ today: localDate() })}`, changes),
  finishTour: () => apiFetch<Me>("/me/tour", { method: "POST" }),
  createTeam: (name: string, logo: File | null) => {
    const form = new FormData();
    form.set("name", name);
    if (logo) form.set("logo", logo);
    return apiFetch<Me>("/teams", { method: "POST", body: form });
  },
  finishTeamSetup: (teamId: string) => apiFetch<void>(`/teams/${teamId}/finish`, { method: "POST" }),
  updateProfile: (profile: ProfileInput) => apiFetch<Me>("/me/profile", { method: "PATCH", body: profileForm(profile) }),
  members: (teamId: string) => apiFetch<TeamMember[]>(`/teams/${teamId}/members`),
  membership: async (): Promise<Me | null> => {
    try {
      return await apiFetch<Me>("/me", undefined, { isPublic: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  removeMember: (teamId: string, userId: string) =>
    apiFetch<void>(`/teams/${teamId}/members/${userId}`, { method: "DELETE" }),
  invites: (teamId: string) => apiFetch<Invite[]>(`/teams/${teamId}/invites`),
  resetInvite: (teamId: string, role: InviteRole) =>
    apiFetch<Invite>(`/teams/${teamId}/invites/${role}/reset`, { method: "POST" }),
  previewInvite: (token: string) =>
    apiFetch<InvitePreview>(`/invites/${encodeURIComponent(token)}`, undefined, { isPublic: true }),
  redeemInvite: (token: string, profile: ProfileInput, playerId: string | null) => {
    const form = profileForm(profile);
    if (playerId) form.set("player_id", playerId);
    return apiFetch<Me>(`/invites/${encodeURIComponent(token)}/redeem`, { method: "POST", body: form });
  },
  vods: () => apiFetch<Vod[]>("/vods"),
  playback: (vodId: string) => apiFetch<{ url: string; expires_in: number }>(`/vods/${vodId}/playback`),
  drawings: (vodId: string) => apiFetch<CanvasSummary[]>(`/drawings?${query({ vod_id: vodId })}`),
  createDrawing: (vodId: string, seconds: number, shape: NewShape) =>
    postJson<Canvas>(`/vods/${vodId}/drawings`, { seconds, shape }),
  boards: () => apiFetch<CanvasSummary[]>("/boards"),
  createBoard: () => postJson<Canvas>("/boards", {}),
  addShape: (kind: CanvasKind, id: string, shape: NewShape) =>
    postJson<{ version: number; shape: Shape }>(`/${kind}/${id}/shapes`, shape),
  addBoardImage: (boardId: string, shape: NewShape & { type: "image" }, file: Blob) => {
    const form = new FormData();
    for (const field of ["id", "x", "y", "w", "h"] as const) form.set(field, String(shape[field]));
    form.set("file", file, "pasted");
    return apiFetch<{ version: number; shape: Shape }>(`/boards/${boardId}/images`, { method: "POST", body: form });
  },
  boardImage: (boardId: string, shapeId: string) =>
    apiFetch<{ url: string; expires_in: number }>(`/boards/${boardId}/images/${shapeId}`),
  moveShape: (kind: CanvasKind, id: string, shapeId: string, [x, y]: Point) =>
    sendJson<{ version: number; shape: Shape }>("PATCH", `/${kind}/${id}/shapes/${shapeId}`, { x, y }),
  removeShape: (kind: CanvasKind, id: string, shapeId: string) =>
    apiFetch<void>(`/${kind}/${id}/shapes/${shapeId}`, { method: "DELETE" }),
  renameCanvas: (kind: CanvasKind, id: string, name: string) => sendJson<CanvasSummary>("PATCH", `/${kind}/${id}`, { name }),
  /** Only the fields given are changed. */
  updateDetails: (id: string, changes: DrawingChanges) =>
    sendJson<CanvasSummary>("PATCH", `/drawings/${id}/details`, changes),
  champions: () => apiFetch<ChampionList>("/champions"),
  drafts: () => apiFetch<DraftSummary[]>("/drafts"),
  draft: (id: string) => apiFetch<Draft>(`/drafts/${encodeURIComponent(id)}`),
  draftContext: (id: string) => apiFetch<DraftContext>(`/drafts/${encodeURIComponent(id)}/context`),
  /** A new series, or the next game of the series that after belongs to. */
  createDraft: (after?: string) => sendJson<Draft>("POST", "/drafts", { after }),
  /** Only the fields given are changed. version is the one last read. */
  updateDraft: (id: string, changes: DraftChanges & { version: number }) => sendJson<Draft>("PATCH", `/drafts/${id}`, changes),
  teamComps: () => apiFetch<TeamComp[]>("/team-comps"),
  /** Changes the comp with this id, or adds one. */
  saveTeamComp: ({ id, ...comp }: NewTeamComp & { id?: string }) =>
    id ? sendJson<TeamComp>("PATCH", `/team-comps/${id}`, comp) : sendJson<TeamComp>("POST", "/team-comps", comp),
  deleteTeamComp: (id: string) => apiFetch<void>(`/team-comps/${id}`, { method: "DELETE" }),
  deleteDraft: (id: string) => apiFetch<void>(`/drafts/${id}`, { method: "DELETE" }),
  deleteCanvas: (kind: CanvasKind, id: string) => apiFetch<void>(`/${kind}/${id}`, { method: "DELETE" }),
};

export const queryKeys = {
  players: ["players"] as const,
  opponents: ["opponents"] as const,
  storageUsage: ["storage-usage"] as const,
  me: ["me"] as const,
  allMembers: ["members"] as const,
  members: (teamId: string) => ["members", teamId] as const,
  invites: (teamId: string) => ["invites", teamId] as const,
  search: (q: string) => ["search", q] as const,
  askStatus: ["ask-status"] as const,
  askChat: ["ask-chat"] as const,
  sources: (filters: SourceFilters) => ["sources", filters] as const,
  source: (id: string) => ["source", id] as const,
  insights: (filters: InsightFilters) => ["insights", filters] as const,
  homeStats: ["home-stats"] as const,
  calendar: ["calendar"] as const,
  eventBrief: (id: string) => ["event-brief", id] as const,
  tasks: (filters: TaskFilters) => ["tasks", filters] as const,
  vods: ["vods"] as const,
  playback: (vodId: string) => ["playback", vodId] as const,
  allDrawings: ["drawings"] as const,
  drawings: (vodId: string) => ["drawings", vodId] as const,
  boards: ["boards"] as const,
  drafts: ["drafts"] as const,
  teamComps: ["team-comps"] as const,
  draft: (id: string) => ["draft", id] as const,
  draftContext: (id: string, opponentId: string | null) => ["draft", id, "context", opponentId] as const,
};

/**
 * useQuery, but still loading while its part of the page hydrates. Parts inside Suspense hydrate
 * late, when a query may already have its answer; showing it then would not match the server's HTML.
 */
function useQuery<TData, TKey extends QueryKey>(
  options: UseQueryOptions<TData, Error, TData, TKey>,
): UseQueryResult<TData, Error> {
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const result = useTanstackQuery(options);
  if (hydrated) return result;
  return {
    data: undefined,
    error: null,
    status: "pending",
    isPending: true,
    isLoading: options.enabled !== false,
    isSuccess: false,
    isError: false,
  } as UseQueryResult<TData, Error>;
}

export function usePlayers() {
  return useQuery({ queryKey: queryKeys.players, queryFn: api.players });
}

export function useOpponents() {
  return useQuery({ queryKey: queryKeys.opponents, queryFn: api.opponents });
}

export function useMe() {
  return useQuery({ queryKey: queryKeys.me, queryFn: api.me, staleTime: Infinity });
}

export function useAskStatus(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.askStatus,
    queryFn: api.askStatus,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useMembers(teamId: string | undefined) {
  return useQuery({ queryKey: queryKeys.members(teamId ?? ""), queryFn: () => api.members(teamId!), enabled: !!teamId });
}

export function useRemoveMember(teamId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.removeMember(teamId!, userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(teamId ?? "") }),
  });
}

/** The team's Coach, Analyst and Player links. Opening them creates any that are missing. */
export function useInvites(teamId: string | undefined) {
  return useQuery({ queryKey: queryKeys.invites(teamId ?? ""), queryFn: () => api.invites(teamId!), enabled: !!teamId });
}

/** Revokes a role's link and makes a new one. */
export function useResetInvite(teamId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (role: InviteRole) => api.resetInvite(teamId!, role),
    onSuccess: (invite) =>
      queryClient.setQueryData<Invite[]>(queryKeys.invites(teamId ?? ""), (current) =>
        current?.map((i) => (i.role === invite.role ? invite : i)),
      ),
  });
}

/** Keyword search for the Ask Ryze pill. Keeps the last results while the next ones load. */
export function useSearch(q: string) {
  return useQuery({
    queryKey: queryKeys.search(q),
    queryFn: () => api.search(q),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useStorageUsage() {
  return useQuery({ queryKey: queryKeys.storageUsage, queryFn: api.storageUsage });
}

export function usePlayer(id: string) {
  const query = usePlayers();
  return { ...query, data: query.data?.find((p) => p.id === id) };
}

export function useOpponent(id: string) {
  const query = useOpponents();
  return { ...query, data: query.data?.find((o) => o.id === id) };
}

export function useSources(filters: SourceFilters) {
  return useQuery({ queryKey: queryKeys.sources(filters), queryFn: () => api.sources(filters), placeholderData: keepPreviousData });
}

/** One file with its transcript and cards, or nothing without an id. A 404 or a bad id is final: the caller may not open it. */
export function useSource(id: string) {
  return useQuery({
    queryKey: queryKeys.source(id),
    queryFn: () => api.source(id),
    enabled: !!id,
    retry: (failures, error) => !(error instanceof ApiError && [404, 422].includes(error.status)) && failures < 1,
  });
}

export function useInsights(filters: InsightFilters) {
  return useQuery({ queryKey: queryKeys.insights(filters), queryFn: () => api.insights(filters) });
}

/** Cards show in lists, file details, search, briefs and Home's counts, so a change refreshes them all. */
export function useUpdateInsight() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: InsightChanges }) => api.updateInsight(id, changes),
    onSettled: () =>
      Promise.all(
        ["insights", "sources", "source", "search", "event-brief", "home-stats", "patches"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

export function useHomeStats() {
  return useQuery({ queryKey: queryKeys.homeStats, queryFn: api.homeStats });
}

/** The saved patches. While the API is reading new ones, looks again every few seconds. */
export function usePatches() {
  return useQuery({
    queryKey: ["patches"],
    queryFn: api.patches,
    refetchInterval: (state) => (state.state.data?.checking ? 3000 : false),
  });
}

export function usePatch(version: string | null) {
  return useQuery({ queryKey: ["patches", version], queryFn: () => api.patch(version!), enabled: version !== null, staleTime: 5 * 60_000 });
}

export function useCalendar() {
  return useQuery({ queryKey: queryKeys.calendar, queryFn: api.calendar });
}

export function useEventBrief(id: string | null) {
  return useQuery({ queryKey: queryKeys.eventBrief(id ?? ""), queryFn: () => api.eventBrief(id!), enabled: !!id });
}

export function useTasks(filters: TaskFilters) {
  return useQuery({ queryKey: queryKeys.tasks(filters), queryFn: () => api.tasks(filters), placeholderData: keepPreviousData });
}

/** Tasks feed the greeting counts too, so any change refreshes both. */
function useTaskMutation<A>(mutationFn: (args: A) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.homeStats });
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["update-task"],
    mutationFn: ({ id, changes }: { id: string; changes: TaskChanges }) => api.updateTask(id, changes),
    // A swiped task moves straight away. If saving fails, reading the lists again brings it back
    onMutate: async ({ id, changes: { status } }) => {
      if (!status) return;
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      for (const [key, list] of queryClient.getQueriesData<TaskList>({ queryKey: ["tasks"] })) {
        if (!list?.items.some((task) => task.id === id)) continue;
        const stays = staysListed(key[1] as TaskFilters, status);
        queryClient.setQueryData<TaskList>(key, {
          items: stays ? list.items.map((task) => (task.id === id ? { ...task, status, overdue: task.overdue && status !== "completed" } : task)) : list.items.filter((task) => task.id !== id),
          total: stays ? list.total : list.total - 1,
        });
      }
    },
    onSettled: () => {
      // While several are saving, only the last reads the lists again, or swiped tasks would flash back
      if (queryClient.isMutating({ mutationKey: ["update-task"] }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.homeStats });
    },
  });
}

export function useAddTask() {
  return useTaskMutation(api.addTask);
}

export function useAddEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.addEvent,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.calendar }),
  });
}

// How often the lists of drawings and boards look for teammates' new ones. An open drawing is live.
const CANVAS_LIST_MS = 15_000;
const JOIN_MS = 5000;

export function useVods() {
  return useQuery({ queryKey: queryKeys.vods, queryFn: api.vods });
}

/** The video's link. It is only replaced when the player asks, so playing isn't interrupted. */
export function usePlayback(vodId: string) {
  return useQuery({
    queryKey: queryKeys.playback(vodId),
    queryFn: () => api.playback(vodId),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    retry: (failures, error) => !(error instanceof ApiError && error.status === 404) && failures < 1,
  });
}

/** A link to a pasted picture. It is only replaced when the picture asks, so it doesn't reload. */
export function useBoardImage(boardId: string, shapeId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["board-image", boardId, shapeId],
    queryFn: () => api.boardImage(boardId, shapeId),
    enabled,
    staleTime: 50 * 60_000,
    gcTime: 50 * 60_000,
  });
}

/**
 * One VOD's drawings. While you draw on a second nobody has drawn on yet, it looks more often,
 * so a teammate's drawing of that second is joined soon after they start it.
 */
export function useDrawings(vodId: string, drawingAt: number | null = null) {
  return useQuery({
    queryKey: queryKeys.drawings(vodId),
    queryFn: () => api.drawings(vodId),
    refetchInterval: (query) =>
      drawingAt !== null && !query.state.data?.some((d) => d.seconds === drawingAt) ? JOIN_MS : CANVAS_LIST_MS,
  });
}

export function useBoards() {
  return useQuery({ queryKey: queryKeys.boards, queryFn: api.boards, refetchInterval: CANVAS_LIST_MS });
}

export function useCreateBoard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.createBoard(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.boards }),
  });
}

export function useRenameCanvas(kind: CanvasKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.renameCanvas(kind, id, name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [kind] }),
  });
}

export function useDeleteCanvas(kind: CanvasKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteCanvas(kind, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [kind] }),
  });
}

/** Every champion, from the list saved in the API. */
export function useChampions() {
  return useQuery({ queryKey: ["champions"], queryFn: api.champions, staleTime: Infinity });
}

export function useDrafts() {
  return useQuery({ queryKey: queryKeys.drafts, queryFn: api.drafts });
}

/** One draft, read again now and then so the team sees a coach's changes. A 404 or a bad id is final. */
export function useDraft(id: string) {
  return useQuery({
    queryKey: queryKeys.draft(id),
    queryFn: () => api.draft(id),
    refetchInterval: CANVAS_LIST_MS,
    retry: (failures, error) => !(error instanceof ApiError && [404, 422].includes(error.status)) && failures < 1,
  });
}

/** What saved drafts, notes and the newest patch say about each champion. */
export function useDraftContext(id: string, opponentId: string | null) {
  return useQuery({ queryKey: queryKeys.draftContext(id, opponentId), queryFn: () => api.draftContext(id) });
}

export function useCreateDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (after?: string) => api.createDraft(after),
    onSuccess: (draft) => {
      queryClient.setQueryData(queryKeys.draft(draft.id), draft);
      return queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
    },
  });
}

export function useDeleteDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.deleteDraft,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.drafts }),
  });
}

export function useTeamComps() {
  return useQuery({ queryKey: queryKeys.teamComps, queryFn: api.teamComps });
}

function useTeamCompChange<Variables>(mutationFn: (variables: Variables) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.teamComps }) });
}

export const useSaveTeamComp = () => useTeamCompChange(api.saveTeamComp);
export const useDeleteTeamComp = () => useTeamCompChange(api.deleteTeamComp);
