/** The signed-in user: their Supabase session, access code and team role. */
import { useMe } from "@/lib/api";
import { roleAccess, type RoleAccess } from "@/lib/roles";
import { getSupabase } from "@/lib/supabase";

export { isStaff, type MemberRole } from "@/lib/roles";

const JOINED_KEY = "ryze-joined";
const SIGNED_OUT_KEY = "ryze-signed-out";
// Left by the old role picker; nothing reads it any more.
const OLD_ROLE_KEY = "ryze-role";

/** The user's role in their team, from their membership. The API decides; this only shapes the page. */
export function useMemberRole(): RoleAccess {
  return roleAccess(useMe().data?.role);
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

/** Remembers that this browser is in a team, so the access screen can offer to continue. */
export function markJoined(): void {
  localStorage.setItem(JOINED_KEY, "1");
  localStorage.removeItem(OLD_ROLE_KEY);
}

/** Signs out of Supabase. Teams and memberships stay in the database. */
export async function signOut(): Promise<void> {
  await getSupabase().auth.signOut().catch((error) => console.error("[ryze] Sign out failed:", error));
  localStorage.removeItem(OLD_ROLE_KEY);
  localStorage.removeItem(JOINED_KEY);
}

/** Signs in anonymously unless this browser already has a session. */
export async function ensureSession(): Promise<void> {
  if (await getAccessToken()) return;
  const { error } = await getSupabase().auth.signInAnonymously();
  if (error) throw error;
}

const MESSAGES: Record<string, string> = {
  invalid_code: "That code is invalid or has expired. Check it and try again.",
  too_many_attempts: "Too many attempts. Try again in 10 minutes.",
  code_claimed: "Someone is setting up this code's team. Try again in a few minutes.",
  not_ready: "The demo isn't ready yet. Try again later.",
};
const FALLBACK = "Something went wrong. Check your connection and try again.";

/** An error whose message can be shown to the user. */
export class AccessError extends Error {}

/**
 * What a checked code leads to: create its team, open the team you're already in, or
 * ask the head coach for an invite because someone else created it.
 */
export type CodeResult = "create" | "member" | "taken";

/** Signs in anonymously if needed, then checks the code. Creating the team comes next. */
export async function redeemAccessCode(code: string): Promise<CodeResult> {
  let failure: unknown;
  try {
    await ensureSession();
    const { data, error } = await getSupabase().rpc("redeem_access_code", { code });
    if (error) throw error;
    const status = data?.status;
    if (status === "member") markJoined();
    if (status === "create" || status === "member" || status === "taken") return status;
    failure = data?.error;
  } catch (error) {
    console.error("[ryze] Could not redeem the access code:", error);
  }
  throw new AccessError((typeof failure === "string" && MESSAGES[failure]) || FALLBACK);
}
