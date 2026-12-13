/**
 * Typed client for the Ryze API, with TanStack Query hooks.
 * Base URL comes from NEXT_PUBLIC_API_URL (web/.env.local), default http://localhost:8000.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { ACCESS_PATH } from "@/lib/nav";
import { getAccessToken, getActiveRole, isSessionConfirmed, markSignedOut, type MemberRole } from "@/lib/session";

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
  sources: { id: string; kind: string; filename: string }[];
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
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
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
    throw new ApiError(response.status, `${init?.method ?? "GET"} ${path} failed with ${response.status}`);
  }
  return (await response.json()) as T;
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
