import { CalendarDays, ListChecks, Sparkles } from "lucide-react";

import { HomeGreeting } from "@/components/HomeGreeting";
import { Card, PageHeader, Placeholder } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";

const STATS = ["VOD hours processed", "Insights captured", "Open action items"];

// The layout only. Real numbers, events and action items come in Step 5.
export default function HomePage() {
  return (
    <>
      <PageHeader title={<HomeGreeting />} description="Here's your team's day at a glance" />
      <div className="flex flex-col gap-4 lg:gap-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6 xl:grid-cols-4">
          <Card className="flex flex-col justify-between gap-8">
            <div>
              <h2 className="flex items-center gap-2 text-lg">
                <span className="size-2 rounded-full bg-purple" aria-hidden />
                Up next
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Your next event appears here</p>
            </div>
            <div className="flex gap-2">
              <Button size="lg" className="px-4" disabled>
                Prep brief
              </Button>
              <Button size="lg" variant="outline" className="px-4" disabled>
                Drop files
              </Button>
            </div>
          </Card>
          {STATS.map((label) => (
            <Card key={label} className="flex flex-col justify-between gap-8">
              <h2 className="font-sans text-sm font-normal tracking-normal text-muted-foreground">{label}</h2>
              <p className="font-heading text-5xl text-muted-foreground">
                <span aria-hidden>–</span>
                <span className="sr-only">No data yet</span>
              </p>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
          <Card title="Today's schedule">
            <Placeholder icon={CalendarDays} label="Schedule" description="Today's scrims, reviews and 1:1s appear here" />
          </Card>
          <Card title="Last debrief">
            <Placeholder icon={Sparkles} label="Highlights" description="Key insights from the latest debrief appear here" />
          </Card>
          <Card title="Action items">
            <Placeholder icon={ListChecks} label="To-dos" description="Each player's action items appear here" />
          </Card>
        </div>
      </div>
    </>
  );
}
