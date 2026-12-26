"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMe } from "@/lib/api";
import { signOut } from "@/lib/session";

/** Asks first: accounts have no password, so signing out gives up the account in this browser for good. */
export function SignOutDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const team = useMe().data?.team.name ?? "your team";
  const [leaving, setLeaving] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !leaving && onOpenChange(next)}>
      <DialogContent className="rounded-card border border-separator bg-card p-6 text-foreground shadow-card ring-0">
        <DialogHeader className="gap-2 pr-8">
          <DialogTitle className="text-lg break-words">Sign out of {team}?</DialogTitle>
          <DialogDescription>
            You can&apos;t open this account again after signing out, and entering an access code starts a new team. To come back
            later, just close the tab.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="-mx-6 -mb-6 mt-1 border-separator bg-card px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={leaving}>
            Stay signed in
          </Button>
          <Button
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              await signOut();
              router.replace("/");
            }}
          >
            Sign out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
