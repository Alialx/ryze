"use client";

import { FileText, Lightbulb, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";

const PAGES = [
  { label: "Home", href: "/" },
  { label: "Library", href: "/library" },
  { label: "Insights", href: "/insights" },
  { label: "Settings", href: "/settings" },
];

// Placeholder results until search is wired to the API.
const PLACEHOLDER_RESULTS = [
  { icon: Lightbulb, label: "Insight results appear here" },
  { icon: FileText, label: "Source file results appear here" },
];

function useIsMac() {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- platform is only known in the browser
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);
  return isMac;
}

export function SearchDialog() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const isMac = useIsMac();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-full max-w-md items-center gap-2 rounded-full border bg-card px-4 text-sm text-muted-foreground transition-colors hover:bg-secondary"
      >
        <Search className="size-4" strokeWidth={1.75} />
        <span className="flex-1 text-left">Search notes, files and players</span>
        <kbd className="rounded-full bg-secondary px-2 py-0.5 font-mono text-xs">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search notes, files and players"
        className="rounded-card!"
      >
        <CommandInput placeholder="Search notes, files and players" />
        <CommandList>
          <CommandEmpty>No results</CommandEmpty>
          <CommandGroup heading="Results">
            {PLACEHOLDER_RESULTS.map(({ icon: Icon, label }) => (
              <CommandItem key={label} disabled>
                <Icon strokeWidth={1.75} />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Go to">
            {PAGES.map((page) => (
              <CommandItem key={page.href} onSelect={() => go(page.href)}>
                {page.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
