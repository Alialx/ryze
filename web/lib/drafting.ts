/** Drafting: the turn order, whose turn it is, and suggestions from what the team has saved. */

import type { Role } from "@/lib/api";
import type { PatchDirection } from "@/lib/patches";

export interface Champion {
  id: string;
  name: string;
  /** Where it is played, the main position first */
  roles: Role[];
}

export interface ChampionList {
  /** For picture addresses */
  version: string;
  champions: Champion[];
}

export interface DraftPrep {
  /** Champion ids by player id */
  pools: Record<string, string[]>;
  priority: string[];
  bans: string[];
}

export type DraftStyle = "teamfight" | "poke" | "dive" | "pick" | "split_push" | "protect";
export type Positions = Partial<Record<Role, string>>;

export interface DraftPlan {
  ours: Positions;
  theirs: Positions;
  style: DraftStyle | null;
  win_condition: string;
  notes: string;
}

export interface DraftSummary {
  id: string;
  series_id: string;
  game: number;
  opponent_id: string | null;
  patch: string | null;
  fearless: boolean;
  our_side: "blue" | "red";
  we_pick_first: boolean;
  /** Champion ids in turn order, null for a missed turn */
  turns: (string | null)[];
  result: "win" | "loss" | null;
  created_by_name: string | null;
  created_at: string;
}

export interface Draft extends DraftSummary {
  prep: DraftPrep;
  plan: DraftPlan;
  version: number;
  /** Fearless: picked by either team earlier in the series */
  locked: string[];
}

export type DraftChanges = Partial<
  Pick<Draft, "opponent_id" | "patch" | "fearless" | "our_side" | "we_pick_first" | "prep" | "turns" | "plan" | "result">
>;

export interface DraftContext {
  /** How many finished drafts against this opponent were counted */
  drafts: number;
  patch: string | null;
  /** notes say this opponent plays the champion; our_notes, that we do against them */
  champions: Record<string, { picked: number; banned: number; notes: number; our_notes: number; patch: PatchDirection | null }>;
}

/** A line-up the team plays often, kept as a note. Not linked to any draft. */
export interface TeamComp {
  id: string;
  name: string;
  positions: Positions;
  style: DraftStyle | null;
  notes: string;
  created_by_name: string | null;
  created_at: string;
}

export type NewTeamComp = Pick<TeamComp, "name" | "positions" | "style" | "notes">;

export type Team = "ours" | "theirs";

/** Who acts on each turn (true: the team picking first) and what they do. Mirrored in api/app/services/draft_suggestions.py. */
const TURNS: readonly { first: boolean; kind: "ban" | "pick" }[] = [
  ...[true, false, true, false, true, false].map((first) => ({ first, kind: "ban" as const })),
  ...[true, false, false, true, true, false].map((first) => ({ first, kind: "pick" as const })),
  ...[false, true, false, true].map((first) => ({ first, kind: "ban" as const })),
  ...[false, true, true, false].map((first) => ({ first, kind: "pick" as const })),
];
export const TURN_COUNT = TURNS.length;

export const DRAFT_ROLES: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];

export const STYLE_OPTIONS: { value: DraftStyle; label: string }[] = [
  { value: "teamfight", label: "Teamfight" },
  { value: "poke", label: "Poke" },
  { value: "dive", label: "Dive" },
  { value: "pick", label: "Catch and pick" },
  { value: "split_push", label: "Split push" },
  { value: "protect", label: "Protect the carry" },
];

/** Whose turn it is and what they do, or null when the draft is finished. */
export function turnAt(index: number, wePickFirst: boolean): { team: Team; kind: "ban" | "pick" } | null {
  const turn = TURNS[index];
  return turn ? { team: turn.first === wePickFirst ? "ours" : "theirs", kind: turn.kind } : null;
}

/** One team's five bans or picks in order: the turn's number and its champion, undefined until it is taken. */
export function slots(
  draft: Pick<DraftSummary, "turns" | "we_pick_first">,
  team: Team,
  kind: "ban" | "pick",
): { turn: number; champion: string | null | undefined }[] {
  return TURNS.flatMap((_, turn) => {
    const at = turnAt(turn, draft.we_pick_first)!;
    return at.team === team && at.kind === kind ? [{ turn, champion: draft.turns[turn] }] : [];
  });
}

export const picksOf = (draft: Pick<DraftSummary, "turns" | "we_pick_first">, team: Team): string[] =>
  slots(draft, team, "pick").flatMap(({ champion }) => champion ?? []);

/** Every way to give the picks a position each, out of the ones they are played in. */
function lineups(picks: string[], roles: Map<string, Role[]>): Positions[] {
  return picks.reduce<Positions[]>(
    (found, pick) => found.flatMap((line) => (roles.get(pick) ?? []).filter((role) => !line[role]).map((role) => ({ ...line, [role]: pick }))),
    [{}],
  );
}

/** The likeliest positions for a team's picks. Picks that fit nowhere else take what is left. */
export function assignRoles(picks: string[], roles: Map<string, Role[]>): Positions {
  // The first line-up favours main positions
  const line: Positions = lineups(picks, roles)[0] ?? {};
  for (const pick of picks) {
    if (Object.values(line).includes(pick)) continue;
    const free = (roles.get(pick) ?? []).find((role) => !line[role]) ?? DRAFT_ROLES.find((role) => !line[role]);
    if (free) line[free] = pick;
  }
  return line;
}

/** Positions a team can still pick for. One is taken only when the picks fill it however they are arranged. */
export function openRoles(picks: string[], roles: Map<string, Role[]>): Role[] {
  const possible = lineups(picks, roles);
  if (!possible.length) return [...DRAFT_ROLES];
  return DRAFT_ROLES.filter((role) => possible.some((line) => !line[role]));
}

/** Why a champion can't be chosen now, for every one that can't. */
export function unavailable(draft: Pick<Draft, "turns" | "locked">): Map<string, string> {
  const reasons = new Map(draft.locked.map((id) => [id, "Picked earlier in this series"]));
  draft.turns.forEach((id, turn) => id && reasons.set(id, TURNS[turn].kind === "ban" ? "Banned" : "Picked"));
  return reasons;
}

export interface Suggestion {
  id: string;
  reasons: string[];
}

/** Collects reasons for champions, each with a weight that only sets the order. */
function collect() {
  const found = new Map<string, { reasons: string[]; weight: number }>();
  const add = (id: string, reason: string, weight: number) => {
    const entry = found.get(id) ?? { reasons: [], weight: 0 };
    entry.reasons.push(reason);
    entry.weight += weight;
    found.set(id, entry);
  };
  return { found, add };
}

/** A change in the newest patch adds to a champion's reasons, but isn't one by itself. */
function addPatch(found: Map<string, { reasons: string[]; weight: number }>, context: DraftContext | undefined) {
  for (const [id, entry] of found) {
    const change = context?.champions[id]?.patch;
    if (!change) continue;
    entry.reasons.push(`${PATCH_WORDS[change]} in ${context!.patch}`);
    entry.weight += { buff: 1, nerf: -1, adjusted: 0 }[change];
  }
}

const best = (found: Map<string, { reasons: string[]; weight: number }>, keep: (id: string) => boolean): Suggestion[] =>
  [...found]
    .filter(([id]) => keep(id))
    .sort(([, a], [, b]) => b.weight - a.weight)
    .slice(0, MAX_SUGGESTIONS)
    .map(([id, { reasons }]) => ({ id, reasons }));

const savedDrafts = (times: number, drafts: number) => `${times} of ${drafts} saved ${drafts === 1 ? "draft" : "drafts"}`;
const inNotes = (count: number) => `In ${count} ${count === 1 ? "note" : "notes"}`;

/**
 * Champions worth adding to the priority picks and target bans against the chosen opponent, with reasons.
 * They come from approved notes, finished saved drafts, and our pools with the newest patch's buffs.
 */
export function prepIdeas({
  draft,
  players,
  context,
  opponent,
}: {
  draft: Pick<Draft, "prep" | "locked">;
  players: readonly { id: string; ign: string }[];
  context: DraftContext | undefined;
  opponent: string;
}): { priority: Suggestion[]; bans: Suggestion[] } {
  const { priority, bans, pools } = draft.prep;
  const picks = collect();
  const targets = collect();
  for (const [id, { picked, notes, our_notes, patch }] of Object.entries(context?.champions ?? {})) {
    const owners = players.filter((player) => pools[player.id]?.includes(id)).map((player) => player.ign);
    if (our_notes) picks.add(id, `${inNotes(our_notes)} on what we play against ${opponent}`, 3);
    if (owners.length && picked) picks.add(id, `${opponent} picked it in ${savedDrafts(picked, context!.drafts)}`, 2);
    if (owners.length && (our_notes || picked || patch === "buff")) picks.add(id, `In ${owners.join(" and ")}'s pool`, 1);
    if (picked) targets.add(id, `${opponent} picked it in ${savedDrafts(picked, context!.drafts)}`, (3 * picked) / context!.drafts);
    if (notes) targets.add(id, `${inNotes(notes)} on ${opponent}`, 2);
  }
  addPatch(picks.found, context);
  addPatch(targets.found, context);
  // One that is already in either list has been decided
  const undecided = (id: string) => ![...priority, ...bans, ...draft.locked].includes(id);
  return { priority: best(picks.found, undecided), bans: best(targets.found, undecided) };
}

const PATCH_WORDS: Record<PatchDirection, string> = { buff: "Buffed", nerf: "Nerfed", adjusted: "Changed" };
const MAX_SUGGESTIONS = 5;

/**
 * Champions to think about on this turn, each with its reasons. On our turns they come from our preparation,
 * notes and saved drafts; on the opponent's, from what they did in saved drafts. Records only, no predictions.
 */
export function suggest({
  draft,
  players,
  roles,
  context,
  opponent,
}: {
  draft: Pick<Draft, "turns" | "we_pick_first" | "locked" | "prep">;
  players: readonly { id: string; ign: string; role: Role }[];
  roles: Map<string, Role[]>;
  context: DraftContext | undefined;
  opponent: string;
}): Suggestion[] {
  const turn = turnAt(draft.turns.length, draft.we_pick_first);
  if (!turn) return [];
  const { found, add } = collect();
  const facts = Object.entries(context?.champions ?? {});
  const drafts = context?.drafts ?? 0;
  const open = openRoles(picksOf(draft, turn.team), roles);

  if (turn.team === "theirs") {
    for (const [id, { picked, banned }] of facts) {
      const times = turn.kind === "pick" ? picked : banned;
      if (times) add(id, `${opponent} ${turn.kind === "pick" ? "picked" : "banned"} it in ${savedDrafts(times, drafts)}`, times);
    }
  } else if (turn.kind === "pick") {
    // Earlier in the list means more wanted, without outweighing another reason
    draft.prep.priority.forEach((id, index, { length }) => add(id, "Priority pick", 3 + (length - index) / (length + 1)));
    for (const { id: playerId, ign, role } of players) {
      if (open.includes(role)) draft.prep.pools[playerId]?.forEach((id) => add(id, `In ${ign}'s pool`, 2));
    }
  } else {
    draft.prep.bans.forEach((id, index, { length }) => add(id, "Target ban", 4 + (length - index) / (length + 1)));
    for (const [id, { picked, notes }] of facts) {
      if (picked) add(id, `${opponent} picked it in ${savedDrafts(picked, drafts)}`, (3 * picked) / drafts);
      if (notes) add(id, `${inNotes(notes)} on ${opponent}`, 2);
    }
  }

  const gone = unavailable(draft);
  addPatch(found, context);
  return best(found, (id) => !gone.has(id) && (turn.kind === "ban" || (roles.get(id) ?? []).some((role) => open.includes(role))));
}

/** Champions whose name holds the search, in one position or any. "kaisa" finds Kai'Sa. */
export function findChampions(champions: Champion[], search: string, role: Role | ""): Champion[] {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return champions.filter((c) => plain(c.name).includes(plain(search)) && (!role || c.roles.includes(role)));
}

/** Drafts by series, the newest series first and its games in order. */
export function groupSeries(drafts: DraftSummary[]): DraftSummary[][] {
  const series = new Map<string, DraftSummary[]>();
  for (const draft of drafts) series.set(draft.series_id, [...(series.get(draft.series_id) ?? []), draft]);
  return [...series.values()].map((games) => games.sort((a, b) => a.game - b.game));
}

/** Gives a position a champion, or empties it. A champion plays one position, so it leaves its old one. */
export function placeChampion(line: Positions, role: Role, champion: string | undefined): Positions {
  const rest = Object.entries(line).filter(([other, id]) => other !== role && id !== champion);
  return { ...Object.fromEntries(rest), ...(champion && { [role]: champion }) };
}

/** Gives a position a champion. The one that had it takes the other's old place. */
export function swapRole(line: Positions, role: Role, champion: string): Positions {
  const from = DRAFT_ROLES.find((other) => line[other] === champion);
  return { ...line, ...(from && { [from]: line[role] }), [role]: champion };
}

/** The saved positions while they still match the picks, or else the likeliest ones. */
export function positionsOf(saved: Positions, picks: string[], roles: Map<string, Role[]>): Positions {
  const placed = Object.values(saved).filter(Boolean);
  return placed.length === picks.length && picks.every((pick) => placed.includes(pick)) ? saved : assignRoles(picks, roles);
}
