import { SnapshotForRole } from "@/components/home/DashboardSnapshot";
import { GetStarted } from "@/components/home/GetStarted";
import { HomeGreeting } from "@/components/home/HomeGreeting";
import { AskRyzeCard, HighlightsCard, ScheduleCard } from "@/components/home/RightColumn";
import { TasksTable } from "@/components/home/TasksTable";
import { UpNextCard } from "@/components/home/UpNextCard";

/**
 * Home: a main column (about 2/3) and a right column (about 1/3), 24px apart.
 * Below 1024px the right column stacks under the main one.
 */
export default function HomePage() {
  return (
    <div className="grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        <HomeGreeting />
        <UpNextCard />
        <GetStarted />
        <SnapshotForRole />
        <TasksTable />
      </div>
      <aside aria-label="Highlights, schedule and Ask Ryze" className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-24 lg:min-h-[calc(100vh-6rem)] lg:self-start">
        <HighlightsCard />
        <ScheduleCard />
        <div className="z-10 lg:sticky lg:bottom-6 lg:mt-auto">
          <AskRyzeCard />
        </div>
      </aside>
    </div>
  );
}
