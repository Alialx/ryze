"use client";

import { LoaderCircle } from "lucide-react";
import { useId, useState } from "react";

import { AvatarPicker, avatarSrc, useObjectUrl } from "@/components/onboarding/AvatarPicker";
import { AvatarStack } from "@/components/onboarding/AvatarStack";
import { CARD_BUTTON, CardActions, FormError, OnboardingCard } from "@/components/onboarding/OnboardingCard";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, type AvatarChoice, type ProfileInput } from "@/lib/api";
import { DEFAULT_AVATAR } from "@/lib/avatars";

export const DISPLAY_NAME_MAX = 60;

/** A display name and a picture: an upload, or a placeholder (the first one unless another is chosen). */
export function ProfileForm({
  title,
  subtitle,
  initialName = "",
  submitLabel,
  onSubmit,
  extra,
  extraValid = true,
  secondary,
}: {
  title: React.ReactNode;
  subtitle: React.ReactNode;
  initialName?: string;
  submitLabel: string;
  onSubmit: (profile: ProfileInput) => Promise<void>;
  /** More fields under the picture, such as a player's roster entry */
  extra?: React.ReactNode;
  /** Whether the extra fields are filled in */
  extraValid?: boolean;
  /** An outline button under the primary one */
  secondary?: React.ReactNode;
}) {
  const nameId = useId();
  const errorId = useId();
  const [name, setName] = useState(initialName);
  const [avatar, setAvatar] = useState<AvatarChoice>({ path: DEFAULT_AVATAR });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const preview = useObjectUrl("file" in avatar ? avatar.file : null);
  const trimmed = name.trim().replace(/\s+/g, " ");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!trimmed) {
      setError("Enter your display name.");
      return;
    }
    if (!extraValid) {
      setError("Choose your roster entry.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit({ display_name: trimmed, avatar });
    } catch (caught) {
      setError(caught instanceof ApiError && caught.detail ? caught.detail : "Ryze couldn't save your profile. Try again.");
      setSaving(false);
    }
  }

  return (
    <OnboardingCard
      top={<AvatarStack center={<Avatar src={avatarSrc(avatar, preview)} name={trimmed || "?"} className="size-20 text-xl ring-2 ring-card" />} />}
      title={title}
      subtitle={subtitle}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label htmlFor={nameId} className="text-sm font-medium">
            Display name
          </label>
          <Input
            id={nameId}
            value={name}
            maxLength={DISPLAY_NAME_MAX}
            autoComplete="nickname"
            placeholder="How your team knows you"
            required
            aria-invalid={error !== null && !trimmed}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => setName(event.target.value)}
            className="h-11"
          />
        </div>
        <AvatarPicker value={avatar} onChange={setAvatar} preview={preview} name={trimmed} />
        {extra}
        <FormError id={errorId}>{error}</FormError>
        <CardActions>
          <Button type="submit" aria-disabled={saving} className={CARD_BUTTON}>
            {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            {submitLabel}
          </Button>
          {secondary}
        </CardActions>
      </form>
    </OnboardingCard>
  );
}
