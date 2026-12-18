"use client";

import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useObjectUrl } from "@/components/onboarding/AvatarPicker";
import { AvatarStack } from "@/components/onboarding/AvatarStack";
import { CARD_BUTTON, CardActions, FormError, OnboardingCard } from "@/components/onboarding/OnboardingCard";
import { TeamAvatar } from "@/components/onboarding/TeamAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, type Me } from "@/lib/api";
import { IMAGE_ACCEPT, imageProblem } from "@/lib/avatars";

export const TEAM_NAME_MAX = 60;

/** Team name and an optional logo. The server copies the template team and makes you head coach. */
export function CreateTeamForm({ onCreated, onBack }: { onCreated: (me: Me) => void; onBack: () => void }) {
  const nameId = useId();
  const logoId = useId();
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [logo, setLogo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const preview = useObjectUrl(logo);
  const trimmed = name.trim().replace(/\s+/g, " ");

  function picked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = imageProblem(file);
    setError(problem);
    if (!problem) setLogo(file);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!trimmed) {
      setError("Enter a team name.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      onCreated(await api.createTeam(trimmed, logo));
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 403
          ? "Your code has timed out. Enter it again to create your team."
          : caught instanceof ApiError && caught.detail
            ? caught.detail
            : "Ryze couldn't create your team. Try again.",
      );
      setSaving(false);
    }
  }

  return (
    <OnboardingCard
      top={<AvatarStack center={<TeamAvatar name={trimmed} logoUrl={preview} />} />}
      title="Create your team"
      subtitle="Ryze sets it up with sample scrims, VODs and insights, so you can explore straight away."
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label htmlFor={nameId} className="text-sm font-medium">
            Team name
          </label>
          <Input
            id={nameId}
            value={name}
            maxLength={TEAM_NAME_MAX}
            autoComplete="organization"
            placeholder="Night Owls"
            required
            aria-invalid={error !== null && !trimmed}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => setName(event.target.value)}
            className="h-11"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span id={logoId} className="text-sm font-medium">
            Team logo <span className="font-normal text-muted-foreground">(optional)</span>
          </span>
          <div className="flex items-center gap-3">
            <TeamAvatar name={trimmed} logoUrl={preview} className="size-12 text-sm ring-0" />
            <Button type="button" variant="outline" className="h-9 px-3.5" aria-describedby={logoId} onClick={() => input.current?.click()}>
              <ImagePlus strokeWidth={1.75} aria-hidden />
              {logo ? "Change logo" : "Upload logo"}
            </Button>
            {logo && (
              <Button type="button" variant="ghost" size="icon" aria-label="Remove the logo" onClick={() => setLogo(null)}>
                <X strokeWidth={1.75} />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">PNG, JPEG or WebP, up to 2 MB. Without one, your initials show.</p>
          <input ref={input} type="file" accept={IMAGE_ACCEPT} hidden onChange={picked} />
        </div>

        <FormError id={errorId}>{error}</FormError>
        <CardActions>
          <Button type="submit" aria-disabled={saving} className={CARD_BUTTON}>
            {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            {saving ? "Creating your team" : "Create team"}
          </Button>
          <Button type="button" variant="outline" className={CARD_BUTTON} onClick={onBack} disabled={saving}>
            Use a different code
          </Button>
        </CardActions>
      </form>
    </OnboardingCard>
  );
}
