"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";

import { LoadError } from "@/components/cards/InsightCard";
import { ChampionIcon, useChampionLookup } from "@/components/drafting/champions";
import { CompDialog } from "@/components/drafting/CompDialog";
import { Pill, SectionHeading } from "@/components/home/parts";
import { Card } from "@/components/Placeholder";
import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTeamComps } from "@/lib/api";
import { DRAFT_ROLES, STYLE_OPTIONS, type TeamComp } from "@/lib/drafting";
import { useMemberRole } from "@/lib/session";

/** Line-ups the team plays often, kept as notes. */
export function TeamComps() {
  const { manage } = useMemberRole();
  const comps = useTeamComps();
  const [editing, setEditing] = useState<TeamComp | "new" | null>(null);
  return (
    <section aria-labelledby="team-comps" className="flex flex-col gap-4">
      <SectionHeading
        id="team-comps"
        aside={
          manage && (
            <Button variant="outline" size="lg" className="px-4" onClick={() => setEditing("new")}>
              <Plus strokeWidth={1.75} aria-hidden />
              Add comp
            </Button>
          )
        }
      >
        Team comps
      </SectionHeading>
      {comps.isPending ? (
        <Skeleton className="h-40 rounded-card" />
      ) : comps.isError ? (
        <Card>
          <LoadError what="the team comps" retry={comps.refetch} />
        </Card>
      ) : !comps.data.length ? (
        <Card>
          <p className="text-sm text-muted-foreground">{manage ? "Save the line-ups your team plays most, with notes on how to play them." : "Line-ups your coaches save appear here."}</p>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
          {comps.data.map((comp) => (
            <li key={comp.id}>
              <CompCard comp={comp} onEdit={manage ? () => setEditing(comp) : undefined} />
            </li>
          ))}
        </ul>
      )}
      <CompDialog comp={editing === "new" ? null : editing} open={editing !== null} onClose={() => setEditing(null)} />
    </section>
  );
}

function CompCard({ comp, onEdit }: { comp: TeamComp; onEdit?: () => void }) {
  const { byId } = useChampionLookup();
  const style = STYLE_OPTIONS.find(({ value }) => value === comp.style)?.label;
  return (
    <Card className="flex h-full flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <h3 className="text-lg break-words">{comp.name}</h3>
          {style && <Pill colors={{ background: "--brain-light", text: "--purple-strong" }}>{style}</Pill>}
        </div>
        {onEdit && (
          <Button variant="ghost" size="icon-lg" aria-label={`Edit ${comp.name}`} onClick={onEdit}>
            <Pencil strokeWidth={1.75} />
          </Button>
        )}
      </div>
      <ul className="grid grid-cols-5 gap-2">
        {DRAFT_ROLES.map((role) => {
          const champion = comp.positions[role];
          return (
            <li key={role} className="flex min-w-0 flex-col items-center gap-1">
              {champion ? <ChampionIcon id={champion} size={48} /> : <span className="size-12 rounded-[12px] bg-secondary" aria-hidden />}
              <span className="w-full truncate text-center text-xs">{champion ? (byId.get(champion)?.name ?? champion) : "Open"}</span>
              <RoleIcon role={role} title={ROLE_LABELS[role]} className="size-4" />
            </li>
          );
        })}
      </ul>
      {comp.notes && <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{comp.notes}</p>}
    </Card>
  );
}
