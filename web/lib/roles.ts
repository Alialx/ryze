/**
 * Team roles, mirroring can() in api/app/permissions.py. The API reads the role from the
 * user's membership and has the final say; these only decide what the app shows.
 */

export type MemberRole = "head_coach" | "coach" | "analyst" | "player";
export type InviteRole = Exclude<MemberRole, "head_coach">;

export const INVITE_ROLES: readonly InviteRole[] = ["coach", "analyst", "player"];

export const ROLE_LABELS: Record<MemberRole, string> = {
  head_coach: "Head coach",
  coach: "Coach",
  analyst: "Analyst",
  player: "Player",
};

/** Head coaches and coaches: approve insights, manage tasks and events, upload any kind. */
export function isStaff(role: MemberRole | null | undefined): boolean {
  return role === "head_coach" || role === "coach";
}

/** What a role may do in the app. Before /me loads, nothing is allowed. */
export interface RoleAccess {
  role: MemberRole | null;
  /** Sees the coach's view: all tasks, suggested and staff-only insights */
  staffView: boolean;
  /** Changes content: approve, edit, add tasks and events */
  manage: boolean;
  /** Removes members and resets invite links */
  manageTeam: boolean;
  /** Sees the members and copies invite links */
  inviteMembers: boolean;
  /** Which upload rules apply: everything, or audio, images and notes */
  uploads: "coach" | "player";
}

export function roleAccess(role: MemberRole | null | undefined): RoleAccess {
  return {
    role: role ?? null,
    staffView: role != null && role !== "player",
    manage: isStaff(role),
    manageTeam: role === "head_coach",
    inviteMembers: isStaff(role),
    uploads: isStaff(role) ? "coach" : "player",
  };
}
