/** League of Legends patches, as the API sends them. */

import type { Role } from "@/lib/api";

export type PatchDirection = "buff" | "nerf" | "adjusted";

export interface PatchList {
  checking: boolean;
  patches: { version: string; published_at: string }[];
}

export interface PatchLine {
  label: string | null;
  before: string | null;
  after: string;
  is_new: boolean;
  /** 1 helps the champion, -1 hurts, null when the numbers don't say. */
  effect: 1 | -1 | null;
}

export interface PatchChange {
  name: string;
  image: string | null;
  /** Where a champion is played, the main position first. Empty for items. */
  roles: Role[];
  direction: PatchDirection;
  groups: {
    name: string | null;
    image: string | null;
    lines: PatchLine[];
  }[];
}

export interface PatchImpact {
  champion: string;
  image: string | null;
  direction: PatchDirection;
  opponent_id: string | null;
  opponent: string | null;
  players: string[];
  advice: string;
  note_count: number;
  notes: { kind: "insight" | "drawing"; id: string; text: string; source_id: string; vod_seconds: number | null }[];
}

export interface Patch {
  version: string;
  published_at: string;
  url: string;
  champions: PatchChange[];
  items: PatchChange[];
  skins: string[];
  chromas: string[];
  impact: PatchImpact[];
}

export const DIRECTION_PILLS: Record<PatchDirection, { label: string; background: string; text: string }> = {
  buff: { label: "Buff", background: "--success-tint", text: "--success-text" },
  nerf: { label: "Nerf", background: "--danger-tint", text: "--danger-text" },
  adjusted: { label: "Adjusted", background: "--blue-tint", text: "--purple-strong" },
};

/** The changes whose name contains the search, in one direction or all of them. */
export function filterChanges(changes: PatchChange[], search: string, direction: PatchDirection | "all"): PatchChange[] {
  // "kaisa" finds Kai'Sa
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return changes.filter(
    (change) => plain(change.name).includes(plain(search)) && (direction === "all" || change.direction === direction),
  );
}

/** Impact cards by who they concern: your own team first, then each opponent. */
export function groupImpact(impact: PatchImpact[]): { id: string; title: string; items: PatchImpact[] }[] {
  const groups = new Map<string, { id: string; title: string; items: PatchImpact[] }>();
  for (const item of impact) {
    const id = item.opponent_id ?? "team";
    const group = groups.get(id) ?? { id, title: item.opponent ?? "Your team", items: [] };
    group.items.push(item);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => Number(b.id === "team") - Number(a.id === "team"));
}

export interface ValuePart {
  text: string;
  changed: boolean;
}

/**
 * Splits an old and a new value into parts, marking the numbers that differ, so
 * "85 (+80% AD)" to "85 (+60% AD)" points at 60% only. Values worded differently are marked whole.
 */
export function compareValues(before: string, after: string): { before: ValuePart[]; after: ValuePart[] } {
  const split = (value: string) => value.split(/(\d*\.?\d+(?:%|s\b)?)/); // odd positions are numbers
  const [old, now] = [split(before), split(after)];
  const sameWords = old.length === now.length && old.every((part, n) => n % 2 === 1 || part === now[n]);
  if (!sameWords) return { before: [{ text: before, changed: true }], after: [{ text: after, changed: true }] };
  const differs = old.map((part, n) => n % 2 === 1 && part !== now[n]);
  // "65 / 100 / 135" reads as one change when each number in it changed
  const changed = differs.map((is, n) => is || (/^\s*[/-]\s*$/.test(old[n]) && differs[n - 1] && differs[n + 1]));
  const join = (parts: string[]) =>
    parts.reduce<ValuePart[]>((joined, text, n) => {
      const last = joined.at(-1);
      if (text === "") return joined;
      if (last && last.changed === Boolean(changed[n])) last.text += text;
      else joined.push({ text, changed: Boolean(changed[n]) });
      return joined;
    }, []);
  return { before: join(old), after: join(now) };
}

/** The tall loading-screen picture that goes with a champion's square icon, or null for anything else. */
export function portraitOf(icon: string | null): string | null {
  const match = icon?.match(/^(https:\/\/ddragon\.leagueoflegends\.com\/cdn)\/[^/]+\/img\/champion\/(\w+)\.png$/);
  return match ? `${match[1]}/img/champion/loading/${match[2]}_0.jpg` : null;
}

/** Where a change sits on the page, for links to it. */
export const changeAnchor = (name: string) => `change-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
