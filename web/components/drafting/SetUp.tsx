"use client";

import { useId } from "react";

import type { StepProps } from "@/components/drafting/DraftEditor";
import { Field } from "@/components/home/parts";
import { Card } from "@/components/Placeholder";
import { Select, type SelectOption } from "@/components/ui/select";
import { useOpponents, usePatches } from "@/lib/api";

/** Who the game is against and the rules it is drafted under. */
export function SetUp({ draft, editable, save }: StepProps) {
  const opponents = useOpponents().data ?? [];
  const patches = usePatches().data?.patches.map(({ version }) => version) ?? [];
  // An older draft keeps its patch in the list
  const versions = draft.patch && !patches.includes(draft.patch) ? [...patches, draft.patch] : patches;
  return (
    <Card title="Set up" className="max-w-3xl">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Choice
          label="Opponent"
          value={draft.opponent_id ?? ""}
          options={[{ value: "", label: "Not chosen" }, ...opponents.map((o) => ({ value: o.id, label: o.name }))]}
          disabled={!editable}
          onChange={(id) => save({ opponent_id: id || null })}
        />
        <Choice
          label="Patch"
          value={draft.patch ?? ""}
          options={[{ value: "", label: "Not chosen" }, ...versions.map((version) => ({ value: version, label: version }))]}
          disabled={!editable}
          onChange={(patch) => save({ patch: patch || null })}
        />
        <Choice
          label="Our side of the map"
          value={draft.our_side}
          options={[
            { value: "blue", label: "Blue side" },
            { value: "red", label: "Red side" },
          ]}
          disabled={!editable}
          onChange={(our_side) => save({ our_side })}
        />
        <Choice
          label="First pick"
          value={draft.we_pick_first ? "us" : "them"}
          options={[
            { value: "us", label: "We pick first" },
            { value: "them", label: "They pick first" },
          ]}
          // Turns already taken belong to a team, so the order is set once the draft starts
          disabled={!editable || draft.turns.length > 0}
          onChange={(first) => save({ we_pick_first: first === "us" })}
        />
        <Choice
          label="Fearless draft"
          value={draft.fearless ? "on" : "off"}
          options={[
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
          disabled={!editable}
          onChange={(fearless) => save({ fearless: fearless === "on" })}
        />
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        With Fearless on, a champion either team picks is locked for the rest of the series. The opponent and Fearless are the same for every game of a series.
      </p>
    </Card>
  );
}

function Choice<Value extends string>({
  label,
  ...select
}: {
  label: string;
  value: Value;
  options: SelectOption<Value>[];
  disabled: boolean;
  onChange: (value: Value) => void;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <Select id={id} {...select} />
    </Field>
  );
}
