"use client";

import { useId, useState } from "react";
import { toast } from "sonner";

import { Field, FIELD_CLASS } from "@/components/home/parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, localDate, useAddEvent, useOpponents, usePlayers, type EventType } from "@/lib/api";
import { EVENT_TYPES } from "@/lib/home";

/** Adds an event to the team's calendar, by hand until Google Calendar sync exists. */
export function AddEventDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const id = useId();
  const players = usePlayers();
  const opponents = useOpponents();
  const addEvent = useAddEvent();
  const [type, setType] = useState<EventType>("scrim");
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(() => localDate());
  const [start, setStart] = useState("19:00");
  const [end, setEnd] = useState("21:00");
  const [opponentId, setOpponentId] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [participants, setParticipants] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const startsAt = new Date(`${day}T${start}`);
    const endsAt = new Date(`${day}T${end}`);
    if (!(endsAt > startsAt)) {
      setError("The event must end after it starts");
      return;
    }
    setError(null);
    addEvent.mutate(
      {
        type,
        title: title.trim() || EVENT_TYPES[type].label,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        opponent_id: opponentId || null,
        meeting_url: meetingUrl.trim() || null,
        participant_player_ids: participants,
      },
      {
        onSuccess: () => {
          toast.success("Event added");
          onOpenChange(false);
          setTitle("");
          setMeetingUrl("");
        },
        onError: (failure) => setError(failure instanceof ApiError && failure.detail ? failure.detail : "Ryze couldn't add the event"),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto p-6 sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Add event</DialogTitle>
            <DialogDescription>It shows in Up next and in this week&apos;s schedule.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Title" htmlFor={`${id}-title`} className="col-span-2">
              <input id={`${id}-title`} className={FIELD_CLASS} value={title} maxLength={200} placeholder="Weekly sync" onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Type" htmlFor={`${id}-type`}>
              <select id={`${id}-type`} className={FIELD_CLASS} value={type} onChange={(e) => setType(e.target.value as EventType)}>
                {Object.entries(EVENT_TYPES).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Opponent" htmlFor={`${id}-opponent`}>
              <select id={`${id}-opponent`} className={FIELD_CLASS} value={opponentId} onChange={(e) => setOpponentId(e.target.value)}>
                <option value="">None</option>
                {opponents.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date" htmlFor={`${id}-day`} className="col-span-2">
              <input id={`${id}-day`} type="date" required className={FIELD_CLASS} value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            <Field label="Starts" htmlFor={`${id}-start`}>
              <input id={`${id}-start`} type="time" required className={FIELD_CLASS} value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Ends" htmlFor={`${id}-end`}>
              <input id={`${id}-end`} type="time" required className={FIELD_CLASS} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
            <Field label="Meeting link (optional)" htmlFor={`${id}-url`} className="col-span-2">
              <input id={`${id}-url`} type="url" className={FIELD_CLASS} value={meetingUrl} placeholder="https://" pattern="https?://.*" onChange={(e) => setMeetingUrl(e.target.value)} />
            </Field>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium">Participants</legend>
            <div className="grid grid-cols-2 gap-2">
              {players.data?.map((player) => (
                <label key={player.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={participants.includes(player.id)}
                    onCheckedChange={(checked) =>
                      setParticipants((current) => (checked ? [...current, player.id] : current.filter((p) => p !== player.id)))
                    }
                  />
                  {player.ign}
                </label>
              ))}
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <DialogFooter className="-mx-6 -mb-6 px-6">
            <Button type="button" size="lg" variant="outline" className="px-4" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="lg" className="px-4" disabled={addEvent.isPending}>
              Add event
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
