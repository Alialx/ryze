"use client";

import { useEffect, useState } from "react";

/**
 * Full screen for part of a page. The browser's full screen is asked for on the whole document,
 * so menus, dialogs and messages still show; the caller covers the page. Where the browser
 * refuses (iPhones), the caller still fills the window.
 */
export function useFullscreen(): [boolean, () => void] {
  const [full, setFull] = useState(false);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      // Leaving the page can keep it in memory, so put everything back.
      setFull(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  // The browser handles Escape itself in its own full screen.
  useEffect(() => {
    if (!full) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.fullscreenElement) return;
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea");
      if (!typing && !document.querySelector("[role=dialog], [role=menu]")) setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  function toggle() {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } else {
      setFull(true);
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }

  return [full, toggle];
}
