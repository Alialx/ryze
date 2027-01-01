"use client";

import { Plus, Search, X } from "lucide-react";
import { useState } from "react";

import { GameIcon } from "@/components/GameIcon";
import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { useChampions, type Role } from "@/lib/api";
import { DRAFT_ROLES, findChampions, type Champion } from "@/lib/drafting";
import { BARE_FIELD_CLASS, FIELD_BOX_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

/** The champion list with quick look-ups. Empty while it loads. */
export function useChampionLookup() {
  const query = useChampions();
  const champions = query.data?.champions ?? [];
  return {
    query,
    champions,
    byId: new Map(champions.map((champion) => [champion.id, champion])),
    roles: new Map(champions.map((champion) => [champion.id, champion.roles])),
  };
}

export function ChampionIcon({ id, size, className }: { id: string; size: number; className?: string }) {
  const version = useChampions().data?.version;
  return (
    <GameIcon
      src={version ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${id}.png` : null}
      name={id}
      size={size}
      className={className}
    />
  );
}

/** The one champion search bar. Give it className="flex-1" beside other controls. */
export function SearchBox({
  value,
  label,
  className,
  onChange,
  onEnter,
}: {
  value: string;
  label: string;
  className?: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
}) {
  return (
    <div className={cn(FIELD_BOX_CLASS, "flex h-9 min-w-0 items-center gap-2 rounded-[12px] px-3", className)}>
      <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      <input
        type="search"
        value={value}
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault(); // it would send a form around it
          onEnter?.();
        }}
        className={BARE_FIELD_CLASS}
      />
    </div>
  );
}

export const ROUND = "flex size-9 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** Every champion to choose one from, by name and position. Those in unavailable are greyed out and say why. */
export function ChampionGrid({
  champions,
  selected,
  unavailable,
  disabled,
  onSelect,
}: {
  champions: Champion[];
  selected: string | null;
  unavailable: Map<string, string>;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const found = findChampions(champions, search, role);
  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox
          value={search}
          label="Search champions"
          className="flex-1"
          onChange={setSearch}
          onEnter={() => {
            const first = found.find(({ id }) => !unavailable.has(id));
            if (search && first && !disabled) onSelect(first.id);
          }}
        />
        <div role="group" aria-label="Position" className="flex gap-0.5">
          {DRAFT_ROLES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={role === value}
              title={ROLE_LABELS[value]}
              onClick={() => setRole(role === value ? "" : value)}
              className={cn(ROUND, "size-7", role === value ? "bg-brain-light" : "hover:bg-accent")}
            >
              <RoleIcon role={value} title={ROLE_LABELS[value]} />
            </button>
          ))}
        </div>
      </div>
      {found.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No champions match</p>
      ) : (
        <ul className="grid max-h-96 grid-cols-[repeat(auto-fill,minmax(68px,1fr))] content-start gap-1 overflow-y-auto overscroll-contain p-1 [scrollbar-width:thin] lg:max-h-none lg:min-h-0 lg:flex-1">
          {found.map(({ id, name }) => {
            const reason = unavailable.get(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  disabled={disabled || !!reason}
                  aria-pressed={selected === id}
                  aria-label={reason ? `${name}, ${reason.toLowerCase()}` : name}
                  title={reason ?? name}
                  onClick={() => onSelect(id)}
                  className={cn(
                    "flex w-full flex-col items-center gap-1 rounded-[12px] p-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    selected === id ? "bg-brain-light ring-2 ring-purple" : "enabled:hover:bg-accent",
                    reason && "opacity-35 grayscale",
                  )}
                >
                  <ChampionIcon id={id} size={44} />
                  <span className="w-full truncate text-center text-xs">{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const MATCHES = 6;

/** A list of champions in order, with a search to add more unless there is one elsewhere. */
export function ChampionSet({
  label,
  ids,
  role = "",
  editable,
  single = false,
  search: searchable = true,
  children,
  onChange,
}: {
  label: string;
  ids: string[];
  /** Shows this position's champions first */
  role?: Role | "";
  editable: boolean;
  /** Close the search after one is added */
  single?: boolean;
  search?: boolean;
  /** More list items, shown after the champions */
  children?: React.ReactNode;
  onChange: (ids: string[]) => void;
}) {
  const { champions, byId } = useChampionLookup();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const matches = findChampions(champions, search, "")
    .filter(({ id }) => !ids.includes(id))
    .sort((a, b) => Number(b.roles.includes(role as Role)) - Number(a.roles.includes(role as Role)))
    .slice(0, MATCHES);
  const add = (id: string) => {
    onChange([...ids, id]);
    setSearch("");
    if (single) setAdding(false);
  };
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label={label} className="flex min-h-9 flex-wrap items-center gap-2">
        {ids.map((id) => {
          const name = byId.get(id)?.name ?? id;
          return (
            <li key={id} className="flex items-center gap-2 rounded-full bg-secondary py-1 pr-3 pl-1 text-sm">
              <ChampionIcon id={id} size={24} className="rounded-full" />
              {name}
              {editable && (
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  onClick={() => onChange(ids.filter((other) => other !== id))}
                  className="-mr-1.5 flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X className="size-3.5" strokeWidth={1.75} aria-hidden />
                </button>
              )}
            </li>
          );
        })}
        {children}
        {!ids.length && !adding && !children && <li className="text-sm text-muted-foreground">None yet</li>}
        {editable && searchable && (
          <li>
            <button
              type="button"
              aria-expanded={adding}
              aria-label={`Add to ${label.toLowerCase()}`}
              onClick={() => setAdding(!adding)}
              className={cn(ROUND, "size-6 bg-brain-light text-purple-strong hover:bg-accent")}
            >
              {adding ? <X className="size-3" strokeWidth={1.75} aria-hidden /> : <Plus className="size-3" strokeWidth={1.75} aria-hidden />}
            </button>
          </li>
        )}
      </ul>
      {adding && editable && (
        <div className="flex flex-col gap-2">
          <SearchBox value={search} label={`Add to ${label.toLowerCase()}`} onChange={setSearch} onEnter={() => search && matches[0] && add(matches[0].id)} />
          <ul className="flex flex-wrap gap-1.5">
            {matches.map(({ id, name }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => add(id)}
                  className="flex items-center gap-2 rounded-full border border-separator py-1 pr-3 pl-1 text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ChampionIcon id={id} size={24} className="rounded-full" />
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
