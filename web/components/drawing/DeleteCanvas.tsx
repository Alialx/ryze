"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDeleteCanvas, type CanvasKind } from "@/lib/api";

interface DeleteProps {
  kind: CanvasKind;
  id: string;
  onDeleted: () => void;
}

const nounFor = (kind: CanvasKind) => (kind === "boards" ? "board" : "drawing");

/** A button that deletes a drawing or board for the whole team, after asking. */
export function DeleteCanvas(props: DeleteProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon-lg" aria-label={`Delete this ${nounFor(props.kind)}`} onClick={() => setOpen(true)}>
        <Trash2 strokeWidth={1.75} />
      </Button>
      <DeleteCanvasDialog {...props} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The question on its own, for menus that open it. */
export function DeleteCanvasDialog({
  kind,
  id,
  onDeleted,
  open,
  onOpenChange: setOpen,
}: DeleteProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const remove = useDeleteCanvas(kind);
  const noun = nounFor(kind);
  return (
    <Dialog open={open} onOpenChange={(next) => !remove.isPending && setOpen(next)}>
      <DialogContent className="rounded-card border border-separator bg-card p-6 text-foreground shadow-card ring-0">
        <DialogHeader className="gap-2 pr-8">
          <DialogTitle className="text-lg">Delete this {noun}?</DialogTitle>
          <DialogDescription>It goes for the whole team, with everything drawn on it. This can&apos;t be undone.</DialogDescription>
        </DialogHeader>
        {remove.isError && (
          <p role="alert" className="text-sm text-purple-strong">
            Ryze couldn&apos;t delete it. Try again.
          </p>
        )}
        <DialogFooter className="-mx-6 -mb-6 mt-1 border-separator bg-card px-6 py-4">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={remove.isPending}>
            Cancel
          </Button>
          <Button
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(id, {
                onSuccess: () => {
                  setOpen(false);
                  onDeleted();
                },
              })
            }
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
