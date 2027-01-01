"use client";

import { useId, useState } from "react";

import { ChampionIcon, useChampionLookup } from "@/components/drafting/champions";
import type { StepProps } from "@/components/drafting/DraftEditor";
import { Field } from "@/components/home/parts";
import { Card } from "@/components/Placeholder";
import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { Select } from "@/components/ui/select";
import { usePlayers } from "@/lib/api";
import { DRAFT_ROLES, picksOf, positionsOf, STYLE_OPTIONS, swapRole, type DraftPlan, type Team } from "@/lib/drafting";
import { FIELD_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

/** Who plays what, how we win, and how the game went. */
export function GamePlan({ draft, editable, opponent, save }: StepProps) {
  const styleId = useId();
  const resultId = useId();
  const change = (plan: Partial<DraftPlan>) => save({ plan: { ...draft.plan, ...plan } });
  return (
    <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-2">
      <Card title="Positions" className="self-start">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <Lineup team="ours" title="Us" draft={draft} editable={editable} onChange={(ours) => change({ ours })} />
          <Lineup team="theirs" title={opponent} draft={draft} editable={editable} onChange={(theirs) => change({ theirs })} />
        </div>
      </Card>
      <Card title="How we win" className="flex flex-col gap-4 self-start">
        <Field label="Team style" htmlFor={styleId}>
          <Select
            id={styleId}
            value={draft.plan.style ?? ""}
            options={[{ value: "", label: "Not chosen" }, ...STYLE_OPTIONS]}
            disabled={!editable}
            onChange={(style) => change({ style: style || null })}
          />
        </Field>
        <TextArea label="Win condition" hint="What has to happen for us to win" value={draft.plan.win_condition} editable={editable} onSave={(win_condition) => change({ win_condition })} />
        <TextArea label="Notes" hint="Lanes, first objectives, things to watch" value={draft.plan.notes} editable={editable} onSave={(notes) => change({ notes })} />
        <Field label="Result" htmlFor={resultId}>
          <Select
            id={resultId}
            value={draft.result ?? ""}
            options={[
              { value: "", label: "Not played yet" },
              { value: "win", label: "Win" },
              { value: "loss", label: "Loss" },
            ]}
            disabled={!editable}
            onChange={(result) => save({ result: result || null })}
          />
        </Field>
      </Card>
    </div>
  );
}

function Lineup({
  team,
  title,
  draft,
  editable,
  onChange,
}: Pick<StepProps, "draft" | "editable"> & { team: Team; title: string; onChange: (line: DraftPlan["ours"]) => void }) {
  const { byId, roles } = useChampionLookup();
  const players = usePlayers().data ?? [];
  const picks = picksOf(draft, team);
  const line = positionsOf(draft.plan[team], picks, roles);
  const options = picks.map((id) => ({ value: id, label: byId.get(id)?.name ?? id }));
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h3 className="truncate text-base">{title}</h3>
      {!picks.length ? (
        <p className="text-sm text-muted-foreground">Picks appear here during the draft.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {DRAFT_ROLES.map((role) => {
            const champion = line[role];
            const player = team === "ours" ? players.find((p) => p.role === role)?.ign : undefined;
            return (
              <li key={role} className="flex items-center gap-2.5">
                <RoleIcon role={role} title={ROLE_LABELS[role]} />
                {champion ? <ChampionIcon id={champion} size={40} /> : <span className="size-10 shrink-0 rounded-[12px] bg-secondary" aria-hidden />}
                <div className="min-w-0 flex-1">
                  {editable && champion ? (
                    <div role="group" aria-label={`${title}, ${ROLE_LABELS[role].toLowerCase()}`}>
                      <Select value={champion} options={options} onChange={(id) => onChange(swapRole(line, role, id))} />
                    </div>
                  ) : (
                    <p className="truncate text-sm font-medium">{champion ? (byId.get(champion)?.name ?? champion) : "Open"}</p>
                  )}
                  {player && <p className="mt-0.5 truncate text-xs text-muted-foreground">{player}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Saves when you leave the box. */
function TextArea({ label, hint, value, editable, onSave }: { label: string; hint: string; value: string; editable: boolean; onSave: (value: string) => void }) {
  const id = useId();
  const [draftText, setDraftText] = useState<string | null>(null);
  if (!editable) {
    return (
      <div className="flex flex-col gap-1.5">
        <h3 className="font-sans text-sm font-medium tracking-normal">{label}</h3>
        <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{value || "Nothing yet"}</p>
      </div>
    );
  }
  return (
    <Field label={label} htmlFor={id}>
      <textarea
        id={id}
        rows={4}
        maxLength={2000}
        placeholder={hint}
        value={draftText ?? value}
        onChange={(event) => setDraftText(event.target.value)}
        onBlur={() => {
          if (draftText !== null && draftText !== value) onSave(draftText);
          setDraftText(null);
        }}
        className={cn(FIELD_CLASS, "resize-y py-2")}
      />
    </Field>
  );
}
