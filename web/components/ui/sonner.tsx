"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Toasts in Ryze's colours and radii. They sit at the top, clear of the tray and the bubble bar. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="top-center"
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--card)",
          "--normal-text": "var(--text)",
          "--normal-border": "var(--separator)",
          "--border-radius": "var(--inner-radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "font-sans shadow-card!",
          description: "text-muted-foreground!",
          actionButton: "rounded-full! bg-primary! px-3! text-primary-foreground! hover:bg-primary-hover!",
        },
      }}
      {...props}
    />
  );
}
