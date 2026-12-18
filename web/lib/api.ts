/**
 * Typed client for the Ryze API, with TanStack Query hooks.
 * Base URL comes from NEXT_PUBLIC_API_URL (web/.env.local), default http://localhost:8000.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ACCESS_PATH } from "@/lib/nav";
import { getAccessToken, getActiveRole, isSessionConfirmed, markSignedOut, type MemberRole } from "@/lib/session";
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

export interface MeRole {
  role: MemberRole;
  /** Who they are, in the player role */
  player: Player | null;
  tour_done: boolean;
}

export interface Me {
  team_name: string;
  roles: MeRole[];
}

export interface SearchResults {
  players: Player[];
  opponents: Opponent[];
  sources: { id: string; kind: string; filename: string; title: string | null }[];
  insights: { id: string; source_id: string; source_kind: string; summary: string; text: string; vod_seconds: number | null }[];
}

export interface Citation {
  insight_id: string;
  source_id: string;
  source_kind: string;
  label: string;
  vod_seconds: number | null;
}

export interface AskAnswer {
  answer: string;
  citations: Citation[];
}

export interface Health {
  status: "ok";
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

/** A request with the sign-in headers. Throws ApiError unless the response is ok. */
export async function apiRequest(path: string, init?: RequestInit): Promise<Response> {
  const token = await getAccessToken();
  if (!token && !isSessionConfirmed()) {
    // The app renders before RequireSession has checked the session. Without one, fail
    // quietly: RequireSession sends the visitor to the access screen, with no
    // "session ended" notice, since there never was one.
    throw new ApiError(401, `${init?.method ?? "GET"} ${path} needs a session`);
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
      "X-Ryze-Role": getActiveRole(),
      ...init?.headers,
    },
  });
  if (response.status === 401) {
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

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return (await (await apiRequest(path, init)).json()) as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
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
  status?: Exclude<TaskStatus, "suggested">;
  player_id?: string | null;
};

export interface Stat {
  value: number;
  previous: number;
}

export interface HomeStats {
  counts: { due_today: number; open_action_items: number; to_review: number };
  snapshot: { vod_hours: Stat; insights_this_week: Stat; patch_changes: Stat & { label: string } } | null;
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

function query(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  return search.toString();
}

function sendJson<T>(method: "PATCH" | "POST", path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export const api = {
  health: () => apiFetch<Health>("/health"),
  players: () => apiFetch<Player[]>("/players"),
  opponents: () => apiFetch<Opponent[]>("/opponents"),
  storageUsage: () => apiFetch<StorageUsage>("/storage/usage"),
  me: () => apiFetch<Me>("/me"),
  search: (q: string) => apiFetch<SearchResults>(`/search?q=${encodeURIComponent(q)}`),
  ask: (question: string) =>
    apiFetch<AskAnswer>("/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),
  initUpload: (body: { filename: string; size_bytes: number; mime: string; quick_hash: string } & UploadMetadata) =>
    postJson<UploadInit>("/uploads/init", body),
  completeUpload: (sourceId: string, parts: UploadedPart[], process: boolean) =>
    postJson<Source>("/uploads/complete", { source_id: sourceId, parts, process }),
  abortUpload: (sourceId: string) => postJson<Source>("/uploads/abort", { source_id: sourceId }),
  processSource: (sourceId: string) => apiFetch<Source>(`/sources/${sourceId}/process`, { method: "POST" }),
  homeStats: () => apiFetch<HomeStats>(`/stats/home?${query({ today: localDate() })}`),
  calendar: () => apiFetch<Calendar>(`/calendar/upcoming?${query({ start: startOfToday(), days: 7 })}`),
  addEvent: (body: NewEvent) => sendJson<CalendarEvent>("POST", "/events", body),
  eventBrief: (id: string) => apiFetch<EventBrief>(`/events/${id}/brief`),
  tasks: (filters: TaskFilters) => apiFetch<TaskList>(`/tasks?${query({ ...filters, today: localDate() })}`),
  addTask: (body: NewTask) => sendJson<Task>("POST", "/tasks", body),
  updateTask: (id: string, changes: TaskChanges) =>
    sendJson<Task>("PATCH", `/tasks/${id}?${query({ today: localDate() })}`, changes),
  finishTour: (role: MemberRole) =>
    apiFetch<Me>("/me/tour", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    }),
};

export const queryKeys = {
  health: ["health"] as const,
  players: ["players"] as const,
  opponents: ["opponents"] as const,
  storageUsage: ["storage-usage"] as const,
  me: ["me"] as const,
  search: (q: string) => ["search", q] as const,
  homeStats: ["home-stats"] as const,
  calendar: ["calendar"] as const,
  eventBrief: (id: string) => ["event-brief", id] as const,
  tasks: (filters: TaskFilters) => ["tasks", filters] as const,
};

export function usePlayers() {
  return useQuery({ queryKey: queryKeys.players, queryFn: api.players });
}

export function useOpponents() {
  return useQuery({ queryKey: queryKeys.opponents, queryFn: api.opponents });
}

export function useMe() {
  return useQuery({ queryKey: queryKeys.me, queryFn: api.me, staleTime: Infinity });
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

export function useHomeStats() {
  return useQuery({ queryKey: queryKeys.homeStats, queryFn: api.homeStats });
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
  return useTaskMutation(({ id, changes }: { id: string; changes: TaskChanges }) => api.updateTask(id, changes));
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
