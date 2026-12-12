/**
 * Typed client for the Ryze API, with TanStack Query hooks.
 * Base URL comes from NEXT_PUBLIC_API_URL (web/.env.local), default http://localhost:8000.
 */
import { useQuery } from "@tanstack/react-query";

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
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...init?.headers },
  });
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
};

export const queryKeys = {
  health: ["health"] as const,
  players: ["players"] as const,
  opponents: ["opponents"] as const,
  storageUsage: ["storage-usage"] as const,
};

export function usePlayers() {
  return useQuery({ queryKey: queryKeys.players, queryFn: api.players });
}

export function useOpponents() {
  return useQuery({ queryKey: queryKeys.opponents, queryFn: api.opponents });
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
