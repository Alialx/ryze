import { Providers } from "@/app/providers";
import { AskProvider } from "@/components/shell/AskPanel";
import { BubbleBar } from "@/components/shell/BubbleBar";
import { RequireSession } from "@/components/shell/RequireSession";
import { TopBar } from "@/components/shell/TopBar";
import { Tour } from "@/components/shell/Tour";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireSession>
      <Providers>
        <AskProvider>
          <BubbleBar />
          {/* Room on the left for the bubble bar, or at the bottom on phones, so nothing sits under it */}
          <div className="mx-auto w-full max-w-[1440px] px-4 pb-28 sm:px-6 md:pr-8 md:pb-12 md:pl-[96px]">
            <TopBar />
            <main>{children}</main>
          </div>
          <Tour />
        </AskProvider>
      </Providers>
    </RequireSession>
  );
}
