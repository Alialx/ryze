"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { ACCESS_PATH } from "@/lib/nav";
import { confirmSession, getAccessToken } from "@/lib/session";

/**
 * Sends signed-out visitors to the access code screen. This is only for convenience:
 * the API checks every request itself.
 *
 * The app is always rendered, so Next.js can prerender and validate every segment for
 * instant navigation; it stays hidden and inert until the browser finds a session.
 * Until then, API calls without a session fail quietly (see apiFetch).
 */
export function RequireSession({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAccessToken()
      .catch(() => null)
      .then((token) => {
        if (cancelled) return;
        if (token) {
          confirmSession();
          setIsSignedIn(true);
        } else {
          router.replace(ACCESS_PATH);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <>
      {!isSignedIn && (
        <div role="status" className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Opening Ryze
        </div>
      )}
      <div hidden={!isSignedIn} inert={!isSignedIn} className={isSignedIn ? "contents" : undefined}>
        {children}
      </div>
    </>
  );
}
