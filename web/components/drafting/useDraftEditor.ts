"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { api, ApiError, queryKeys } from "@/lib/api";
import type { Draft, DraftChanges } from "@/lib/drafting";

/**
 * Shows each change at once and saves them one request at a time, in order. Changes made while
 * one is saving go together in the next.
 */
export function useDraftEditor(saved: Draft) {
  const queryClient = useQueryClient();
  const [unsaved, setUnsaved] = useState<DraftChanges>({});
  const waiting = useRef<DraftChanges>({});
  const saving = useRef(false);
  const key = queryKeys.draft(saved.id);

  async function flush() {
    if (saving.current) return;
    saving.current = true;
    try {
      while (Object.keys(waiting.current).length) {
        const sent = waiting.current;
        waiting.current = {};
        try {
          // A refresh that started earlier would bring back the old draft
          await queryClient.cancelQueries({ queryKey: key, exact: true });
          const { version } = queryClient.getQueryData<Draft>(key) ?? saved;
          const updated = await api.updateDraft(saved.id, { ...sent, version });
          await queryClient.cancelQueries({ queryKey: key, exact: true });
          queryClient.setQueryData(key, updated);
          setUnsaved({ ...waiting.current });
        } catch (error) {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
            // Refused, so trying again won't help: show what is saved
            waiting.current = {};
            setUnsaved({});
            toast.error(error.status === 409 ? "Someone else changed this draft. Here is the latest" : error.detail || "Ryze couldn't save that");
            await queryClient.invalidateQueries({ queryKey: key });
          } else {
            waiting.current = { ...sent, ...waiting.current };
            toast.error("Ryze couldn't save the draft", { id: "draft-save", action: { label: "Try again", onClick: () => void flush() } });
          }
          return;
        }
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
    } finally {
      saving.current = false;
    }
  }

  function save(changes: DraftChanges) {
    waiting.current = { ...waiting.current, ...changes };
    setUnsaved((current) => ({ ...current, ...changes }));
    void flush();
  }

  return { draft: { ...saved, ...unsaved }, save };
}
