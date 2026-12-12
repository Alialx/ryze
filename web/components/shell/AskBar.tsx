import { Mic, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

// Empty shell for now: suggested chips, answers and citations come in Step 8.
export function AskBar() {
  return (
    <div className="fixed right-6 bottom-6 z-40 w-[380px]">
      <div className="flex items-center gap-2 rounded-full border bg-card py-2 pr-2 pl-4">
        <Sparkles className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
        <input
          type="text"
          placeholder="Ask Ryze anything"
          aria-label="Ask Ryze"
          disabled
          className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
        <Button size="icon" variant="secondary" aria-label="Ask by voice" disabled>
          <Mic className="size-4" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}
