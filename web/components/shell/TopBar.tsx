import { Bell } from "lucide-react";

import { SearchDialog } from "@/components/shell/SearchDialog";
import { Button } from "@/components/ui/button";

export function TopBar() {
  return (
    <header className="flex items-center gap-4 py-6">
      <div className="flex flex-1">
        <SearchDialog />
      </div>
      <Button variant="ghost" size="icon-lg" aria-label="Notifications" className="bg-card">
        <Bell className="size-[18px]" strokeWidth={1.75} />
      </Button>
      <div
        className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground"
        aria-label="Head coach"
        title="Head coach"
      >
        HC
      </div>
    </header>
  );
}
