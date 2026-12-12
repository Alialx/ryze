import { AskBar } from "@/components/shell/AskBar";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col pr-6">
        <TopBar />
        <main className="flex-1 pb-28">{children}</main>
      </div>
      <AskBar />
    </div>
  );
}
