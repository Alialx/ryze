"use client";

import { ArrowRight, ExternalLink, FileDiff, Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";

import { Pill } from "@/components/home/parts";
import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { citationHref } from "@/components/shell/AskPanel";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe, usePatch, usePatches, type Role } from "@/lib/api";
import { BARE_FIELD_CLASS, FIELD_BOX_CLASS } from "@/lib/fields";
import {
  changeAnchor,
  compareValues,
  DIRECTION_PILLS,
  filterChanges,
  groupImpact,
  portraitOf,
  type Patch,
  type PatchChange,
  type PatchDirection,
  type PatchImpact,
  type PatchLine,
} from "@/lib/patches";
import { cn } from "@/lib/utils";

const LINK_CLASS =
  "rounded-sm text-purple underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const DIRECTIONS = [
  { value: "all", label: "All changes" },
  { value: "buff", label: "Buffs" },
  { value: "nerf", label: "Nerfs" },
  { value: "adjusted", label: "Adjusted" },
] as const;

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** A champion, item or ability picture. Its first letter shows when there is none or it doesn't load. */
function GameIcon({ src, name, size, className }: { src: string | null; name: string; size: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-brain-light text-sm font-medium text-purple-strong",
        className,
      )}
    >
      {src && !broken ? (
        // Enlarged to crop out the dark frame painted into the artwork
        <Image src={src} alt="" width={size} height={size} className="size-full scale-[1.17] object-cover" onError={() => setBroken(true)} />
      ) : (
        name.charAt(0)
      )}
    </span>
  );
}

/** The main position with its name, then icons for the others, in the corner of the picture. */
function Lanes({ roles }: { roles: Role[] }) {
  if (roles.length === 0) return null;
  return (
    <span className="absolute bottom-1.5 left-1.5 flex h-7 items-center gap-1 rounded-full bg-card pr-2.5 pl-1.5 text-xs font-medium text-purple-strong">
      <span className="sr-only">Played in </span>
      {roles.map((role, n) =>
        n === 0 ? (
          <span key={role} className="flex items-center gap-1">
            <RoleIcon role={role} className="size-4" />
            {ROLE_LABELS[role]}
          </span>
        ) : (
          <RoleIcon key={role} role={role} title={ROLE_LABELS[role]} className="size-4 opacity-60" />
        ),
      )}
    </span>
  );
}

/** A champion's tall picture, as high as its row up to its own shape. Falls back to the square icon. */
function Portrait({ change }: { change: PatchChange }) {
  const [broken, setBroken] = useState(false);
  const src = broken ? null : portraitOf(change.image);
  return (
    <div className="relative flex h-40 w-36 items-center justify-center overflow-hidden rounded-[14px] bg-brain-light lg:h-auto lg:max-h-64 lg:min-h-40 lg:flex-1">
      {src ? (
        // Enlarged to crop out the dark frame painted into the artwork. Faces are near the top.
        <Image
          src={src}
          alt=""
          fill
          sizes="144px"
          className="scale-[1.17] object-cover object-[50%_4%]"
          onError={() => setBroken(true)}
        />
      ) : (
        <GameIcon src={change.image} name={change.name} size={64} />
      )}
      <Lanes roles={change.roles} />
    </div>
  );
}

function DirectionPill({ direction }: { direction: PatchDirection }) {
  const { label, background, text } = DIRECTION_PILLS[direction];
  return <Pill colors={{ background, text }}>{label}</Pill>;
}

function ImpactItem({ item }: { item: PatchImpact }) {
  const more = item.note_count - item.notes.length;
  return (
    <li className="flex gap-3">
      <GameIcon src={item.image} name={item.champion} size={44} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <a href={`#${changeAnchor(item.champion)}`} className={cn(LINK_CLASS, "font-medium text-foreground")}>
            {item.champion}
          </a>
          <DirectionPill direction={item.direction} />
          {item.players.length > 0 && <span className="text-xs text-muted-foreground">{item.players.join(", ")}</span>}
        </div>
        <p className="text-sm">{item.advice}</p>
        <ul className="flex flex-col gap-1" aria-label={`Notes that mention ${item.champion}`}>
          {item.notes.map((note) => {
            const href =
              note.vod_seconds === null
                ? null // files other than VODs have no page of their own yet
                : citationHref({
                    citation_id: `${note.kind}:${note.id}`,
                    source_id: note.source_id,
                    source_kind: "vod",
                    vod_seconds: note.vod_seconds,
                  });
            const text = `“${note.text}”`;
            return (
              <li key={note.id} className="border-l-2 border-separator pl-2.5 text-xs leading-5 text-muted-foreground">
                {href ? (
                  <Link href={href} className={LINK_CLASS}>
                    {text}
                  </Link>
                ) : (
                  text
                )}
              </li>
            );
          })}
          {more > 0 && <li className="pl-3 text-xs text-muted-foreground">and {more} more</li>}
        </ul>
      </div>
    </li>
  );
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

const TRIANGLES: Record<PatchDirection, string> = {
  buff: "M8 3.5 14 12.5H2Z",
  nerf: "M8 12.5 2 3.5H14Z",
  adjusted: "M8 1.5 12 6.5H4Z M8 14.5 4 9.5H12Z",
};

/** A triangle pointing up for a buff and down for a nerf; one of each when it's mixed. */
function DirectionIcon({ direction }: { direction: PatchDirection }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4 shrink-0" fill="currentColor" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round">
      <path d={TRIANGLES[direction]} />
    </svg>
  );
}

/** Labelled pictures in the summary that jump to each change. */
function SummaryIcons({ label, changes, onPick }: { label: string; changes: PatchChange[]; onPick: () => void }) {
  // Stays when empty, so that the rows of each column line up
  if (changes.length === 0) return <div className="hidden md:block" />;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-sans text-sm text-muted-foreground">{label}</h3>
      <ul className="flex flex-wrap gap-2.5">
        {changes.map((change) => (
          <li key={change.name}>
            <a
              href={`#${changeAnchor(change.name)}`}
              title={change.name}
              onClick={onPick}
              className="block rounded-[12px] transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <GameIcon src={change.image} name={change.name} size={56} />
              <span className="sr-only">{change.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What got stronger and weaker at a glance: a column each, with champions above items. */
function Summary({ patch, onPick }: { patch: Patch; onPick: () => void }) {
  const columns = (["buff", "nerf", "adjusted"] as const)
    .map((direction) => ({
      direction,
      champions: patch.champions.filter((change) => change.direction === direction),
      items: patch.items.filter((change) => change.direction === direction),
    }))
    .filter(({ champions, items }) => champions.length + items.length > 0);
  return (
    <section aria-label="Summary" className="grid gap-x-10 gap-y-8 md:auto-cols-fr md:grid-flow-col md:grid-rows-[repeat(3,auto)] md:gap-y-4">
      {columns.map(({ direction, champions, items }) => (
        <div key={direction} className="flex flex-col gap-4 md:row-span-3 md:grid md:grid-rows-subgrid">
          <div className="flex flex-wrap items-baseline gap-x-2.5">
            <h2 className="flex items-center gap-2 text-xl" style={{ color: `var(${DIRECTION_PILLS[direction].text})` }}>
              <DirectionIcon direction={direction} />
              {DIRECTION_PILLS[direction].label}
            </h2>
            <p className="text-sm text-muted-foreground">
              {[champions.length > 0 && count(champions.length, "champion"), items.length > 0 && count(items.length, "item")]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
          <SummaryIcons label="Champions" changes={champions} onPick={onPick} />
          <SummaryIcons label="Items" changes={items} onPick={onPick} />
        </div>
      ))}
    </section>
  );
}

/** What the patch means for the team and its opponents, from the notes that name a changed champion. */
function Impact({ impact }: { impact: PatchImpact[] }) {
  const team = useMe().data?.team.name ?? "your team";
  return (
    <section aria-labelledby="impact" className="flex flex-col gap-3">
      <h2 id="impact" className="text-xl">
        What this means for {team}
      </h2>
      {impact.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No notes of {team} and opponents name a champion this patch.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
          {groupImpact(impact).map((group) => (
            <Card key={group.id} title={group.title}>
              <ul className="flex flex-col gap-5">
                {group.items.map((item) => (
                  <ImpactItem key={item.champion} item={item} />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

// Picture and name, ability, then the old and new values. Shared by the headings and every card, so they line up.
const ROW = "lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-6";
const ABILITY = "lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-6";
const VALUES = "grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2";

const EFFECTS = {
  buff: { mark: "bg-success-tint text-success-text", label: "Buff: " },
  nerf: { mark: "bg-danger-tint text-danger-text", label: "Nerf: " },
  unclear: { mark: "bg-blue-tint text-purple-strong", label: "" },
};

/** One change: the old value, then the new one with what differs marked green or red. */
function ChangeLine({ line }: { line: PatchLine }) {
  const { mark, label } = EFFECTS[line.effect === 1 ? "buff" : line.effect === -1 ? "nerf" : "unclear"];
  const values = line.before === null ? null : compareValues(line.before, line.after);
  return (
    <li className="flex flex-col gap-1 text-sm">
      {(line.label || line.is_new) && (
        <p className="flex items-center gap-2 font-medium text-purple-strong">
          {line.is_new && <span className="rounded-full bg-brain-light px-2 text-xs leading-5">New</span>}
          {line.label}
        </p>
      )}
      {values ? (
        <div className={cn(VALUES, "leading-6 tabular-nums")}>
          <p className="text-muted-foreground">
            <span className="sr-only">Before: </span>
            {line.before}
          </p>
          <p className="flex gap-2">
            <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0">
              <span className="sr-only">{label}now </span>
              {values.after.map((part, n) =>
                part.changed ? (
                  <span key={n} className={cn("rounded-[6px] box-decoration-clone px-1 py-0.5 font-medium", mark)}>
                    {part.text}
                  </span>
                ) : (
                  part.text
                ),
              )}
            </span>
          </p>
        </div>
      ) : (
        <p className="leading-6">{line.after}</p>
      )}
    </li>
  );
}

function ChangeCard({ change, portrait }: { change: PatchChange; portrait: boolean }) {
  return (
    <li
      id={changeAnchor(change.name)}
      className={cn(
        // Rows off the screen aren't drawn until they're near it
        "scroll-mt-28 rounded-card border border-separator bg-card p-5 shadow-card [contain-intrinsic-size:auto_14rem] [content-visibility:auto] target:border-purple-soft",
        ROW,
      )}
    >
      <div className="mb-4 flex flex-col gap-2.5 lg:mb-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-lg leading-6">{change.name}</h3>
          <DirectionPill direction={change.direction} />
        </div>
        {portrait ? <Portrait change={change} /> : <GameIcon src={change.image} name={change.name} size={56} />}
      </div>
      <div className="flex flex-col divide-y divide-separator">
        {change.groups.map((group, index) => (
          <div key={index} className={cn("py-4 first:pt-0 last:pb-0", ABILITY)}>
            <h4 className="mb-2 flex items-center gap-2.5 font-sans text-sm font-medium tracking-normal lg:mb-0 lg:items-start lg:leading-7">
              {group.image && <GameIcon src={group.image} name={group.name ?? change.name} size={28} className="rounded-[8px]" />}
              {group.name ?? "Stats"}
            </h4>
            <ul className="flex flex-col gap-3">
              {group.lines.map((line, n) => (
                <ChangeLine key={n} line={line} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </li>
  );
}

function ChangeList({ id, title, changes, portraits = false }: { id: string; title: string; changes: PatchChange[]; portraits?: boolean }) {
  if (changes.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="flex items-baseline gap-2.5 text-xl">
        {title} <span className="text-muted-foreground tabular-nums">{changes.length}</span>
      </h2>
      <div aria-hidden className={cn("hidden px-5 text-xs font-medium text-muted-foreground", ROW)}>
        <span />
        <div className={ABILITY}>
          <span>What changed</span>
          <div className={VALUES}>
            <span>Before</span>
            <span className="pl-6">Now</span>
          </div>
        </div>
      </div>
      <ul className="flex flex-col gap-3">
        {changes.map((change) => (
          <ChangeCard key={change.name} change={change} portrait={portraits} />
        ))}
      </ul>
    </section>
  );
}

/** Skins and chromas don't change how the game plays, so they are only named. */
function Cosmetics({ patch }: { patch: Patch }) {
  const lists = [
    { label: "Skins", names: patch.skins },
    { label: "Chromas", names: patch.chromas },
  ].filter((list) => list.names.length > 0);
  if (lists.length === 0) return null;
  return (
    <Card title="Cosmetics">
      <dl className="flex flex-col gap-3 text-sm">
        {lists.map((list) => (
          <div key={list.label}>
            <dt className="font-medium">{list.label}</dt>
            <dd className="text-muted-foreground">{list.names.join(", ")}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function PatchDetail({ patch }: { patch: Patch }) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<PatchDirection | "all">("all");
  const champions = filterChanges(patch.champions, search, direction);
  const items = filterChanges(patch.items, search, direction);
  return (
    <div className="flex flex-col gap-8">
      {/* A picked change must be in the list to jump to it */}
      <Summary
        patch={patch}
        onPick={() => {
          setSearch("");
          setDirection("all");
        }}
      />
      <Impact impact={patch.impact} />
      <div className="flex flex-wrap items-center gap-2">
        <label className={cn(FIELD_BOX_CLASS, "flex h-10 min-w-48 flex-1 items-center gap-2 rounded-full px-3.5 sm:max-w-xs")}>
          <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Search champions and items</span>
          <input
            type="search"
            value={search}
            placeholder="Search champions and items"
            onChange={(event) => setSearch(event.target.value)}
            className={cn(BARE_FIELD_CLASS, "h-full")}
          />
        </label>
        <label htmlFor={`${id}-direction`} className="sr-only">
          Kind of change
        </label>
        <Select id={`${id}-direction`} className="w-40" value={direction} options={DIRECTIONS} onChange={setDirection} />
      </div>
      {champions.length + items.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          No changes match
        </p>
      )}
      <ChangeList id="champions" title="Champions" changes={champions} portraits />
      <ChangeList id="items" title="Items" changes={items} />
      <Cosmetics patch={patch} />
      <p className="text-xs text-muted-foreground">
        Changes come from Riot Games&apos; public patch notes; Ryze works out Buff and Nerf from the numbers: green helps, red hurts, and blue is mixed or unclear. Other modes and bug
        fixes are in the{" "}
        <a href={patch.url} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          full notes
        </a>
        . Ryze isn&apos;t endorsed by Riot Games.
      </p>
    </div>
  );
}

export function PatchChanges() {
  const id = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const list = usePatches();
  const patches = list.data?.patches ?? [];
  const version = chosen ?? patches[0]?.version ?? null;
  const patch = usePatch(version);
  const published = patches.find((p) => p.version === version)?.published_at;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6">
        <PageHeader
          title="Patch changes"
          description={published ? `Patch ${version}, released ${longDate(published)}` : "What changed in League of Legends"}
        />
        {version && (
          <div className="mb-6 flex items-center gap-2 lg:mb-8">
            <label htmlFor={`${id}-patch`} className="sr-only">
              Patch
            </label>
            <Select
              id={`${id}-patch`}
              className="w-40"
              value={version}
              options={patches.map((p) => ({ value: p.version, label: `Patch ${p.version}` }))}
              onChange={setChosen}
            />
            {patch.data && (
              <a
                href={patch.data.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 items-center gap-1.5 rounded-full border border-separator bg-card px-3.5 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                Full notes
                <ExternalLink className="size-4" strokeWidth={1.75} aria-hidden />
              </a>
            )}
          </div>
        )}
      </div>
      {list.isError || patch.isError ? (
        <Card>
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            Ryze couldn&apos;t load the patch changes.
            <Button variant="outline" onClick={() => void (list.isError ? list.refetch() : patch.refetch())}>
              Try again
            </Button>
          </div>
        </Card>
      ) : patch.data ? (
        <PatchDetail key={patch.data.version} patch={patch.data} />
      ) : list.data && !version && !list.data.checking ? (
        <Placeholder
          icon={FileDiff}
          label="No patch notes yet"
          description="Ryze couldn't read them from Riot's site. It tries again within the hour."
          className="min-h-64"
        />
      ) : (
        <div role="status" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6">
          <span className="sr-only">Loading patch changes</span>
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-56 rounded-card" />
          ))}
        </div>
      )}
    </>
  );
}
