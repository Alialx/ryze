/** The signed-in user: their Supabase session, access code and active role. */
import { useSyncExternalStore } from "react";

import { getSupabase } from "@/lib/supabase";

export type MemberRole = "coach" | "player";

const ROLE_KEY = "ryze-role";
const JOINED_KEY = "ryze-joined";
const SIGNED_OUT_KEY = "ryze-signed-out";

export function getActiveRole(): MemberRole {
  return localStorage.getItem(ROLE_KEY) === "player" ? "player" : "coach";
}

const roleListeners = new Set<() => void>();

export function setActiveRole(role: MemberRole): void {
  localStorage.setItem(ROLE_KEY, role);
  roleListeners.forEach((listener) => listener());
}

/** The active role, re-rendering when it changes. */
export function useActiveRole(): MemberRole {
  return useSyncExternalStore(
    (listener) => {
      roleListeners.add(listener);
      return () => roleListeners.delete(listener);
    },
    getActiveRole,
    () => "coach",
  );
}

/** The current access token, refreshed when needed, or null when signed out. */
export async function getAccessToken(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.access_token ?? null;
}

let sessionConfirmed = false;

/** Called by RequireSession once the browser has a session. */
export function confirmSession(): void {
  sessionConfirmed = true;
}

/** Whether RequireSession has found a session since the page loaded. */
export function isSessionConfirmed(): boolean {
  return sessionConfirmed;
}

/** Whether this browser is signed in and last joined a team. The API still checks it. */
export async function hasJoinedTeam(): Promise<boolean> {
  if (!localStorage.getItem(JOINED_KEY)) return false;
  return (await getAccessToken().catch(() => null)) !== null;
}

/** Called when the API refuses the session, so the access code screen can explain why. */
export function markSignedOut(): void {
  localStorage.removeItem(JOINED_KEY);
  sessionStorage.setItem(SIGNED_OUT_KEY, "1");
}

/** The explanation for being sent back, shown once. */
export function takeSignedOutNotice(): string | null {
  if (!sessionStorage.getItem(SIGNED_OUT_KEY)) return null;
  sessionStorage.removeItem(SIGNED_OUT_KEY);
  return "Your session has ended. Enter your code to open Ryze again.";
}

/** Signs out of Supabase and forgets the role. Teams and memberships stay in the database. */
export async function signOut(): Promise<void> {
  await getSupabase().auth.signOut().catch((error) => console.error("[ryze] Sign out failed:", error));
  localStorage.removeItem(ROLE_KEY);
  localStorage.removeItem(JOINED_KEY);
}

const MESSAGES: Record<string, string> = {
  invalid_code: "That code is invalid or has expired. Check it and try again.",
  too_many_attempts: "Too many attempts. Try again in 10 minutes.",
  not_ready: "The demo isn't ready yet. Try again later.",
};
const FALLBACK = "Something went wrong. Check your connection and try again.";

/** An error whose message can be shown to the user. */
export class AccessError extends Error {}

/** Signs in anonymously if needed, then joins the code's team. */
export async function redeemAccessCode(code: string): Promise<void> {
  let failure: unknown;
  try {
    const supabase = getSupabase();
    if (!(await getAccessToken())) {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
    }
    const { data, error } = await supabase.rpc("redeem_access_code", { code });
    if (error) throw error;
    if (data?.team_id) {
      // The role picker on the access code screen sets the role next.
      localStorage.setItem(JOINED_KEY, "1");
      return;
    }
    failure = data?.error;
  } catch (error) {
    console.error("[ryze] Could not redeem the access code:", error);
  }
  throw new AccessError((typeof failure === "string" && MESSAGES[failure]) || FALLBACK);
}
