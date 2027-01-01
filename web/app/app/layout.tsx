import { Providers } from "@/app/providers";
import { AskProvider } from "@/components/shell/AskPanel";
import { BubbleBar } from "@/components/shell/BubbleBar";
import { DropOverlay } from "@/components/shell/DropOverlay";
import { ProcessingTray } from "@/components/shell/ProcessingTray";
import { RequireSession } from "@/components/shell/RequireSession";
import { TopBar } from "@/components/shell/TopBar";
import { Tour } from "@/components/shell/Tour";
import { UploadProvider } from "@/components/shell/UploadProvider";
import { ViewAsBar } from "@/components/shell/ViewAsBar";
import { Toaster } from "@/components/ui/sonner";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireSession>
      <Providers>
        <UploadProvider>
        <AskProvider>
          <BubbleBar />
          {/* Room on the left for the bubble bar, or at the bottom on phones, so nothing sits under it */}
          {/* A page with data-fill is as tall as the window on wide screens and scrolls inside itself */}
          <div className="mx-auto w-full max-w-[1440px] px-4 pb-28 sm:px-6 md:pr-8 md:pb-12 md:pl-[96px] lg:has-data-fill:h-dvh lg:has-data-fill:min-h-[40rem] lg:has-data-fill:flex lg:has-data-fill:flex-col lg:has-data-fill:pb-6">
            <ViewAsBar />
            <TopBar />
            <main className="lg:has-data-fill:min-h-0 lg:has-data-fill:flex-1">{children}</main>
          </div>
          <Tour />
          <DropOverlay />
          <ProcessingTray />
          <Toaster />
        </AskProvider>
        </UploadProvider>
      </Providers>
    </RequireSession>
  );
}
