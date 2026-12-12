import { Card, Placeholder } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <div className="flex flex-col gap-6">
      <Placeholder label="Greeting" description="Coach name and a one-line summary of the day" className="min-h-20" />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="flex flex-col justify-between gap-6 rounded-card bg-ai-gradient p-6 xl:col-span-1">
          <div>
            <p className="text-sm text-muted-foreground">Up next</p>
            <p className="mt-1 text-sm">Next event: opponent and time</p>
          </div>
          <div className="flex gap-2">
            <Button size="lg" className="px-4" disabled>
              Prep brief
            </Button>
            <Button size="lg" variant="outline" className="px-4" disabled>
              Drop files
            </Button>
          </div>
        </section>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 xl:col-span-2">
          <Placeholder label="VOD hours processed" description="Stat tile with change badge" className="bg-card" />
          <Placeholder label="Insights captured" description="Stat tile with change badge" className="bg-card" />
          <Placeholder label="Open action items" description="Stat tile with change badge" className="bg-card" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <h2 className="mb-4 text-lg">Today&apos;s schedule</h2>
          <Placeholder label="Schedule list" description="Today's scrims, reviews and 1:1s" />
        </Card>
        <Card>
          <h2 className="mb-4 text-lg">Highlights from last debrief</h2>
          <Placeholder label="Highlights" description="Key insights from the latest debrief" />
        </Card>
        <Card>
          <h2 className="mb-4 text-lg">Action items</h2>
          <Placeholder label="Action items by player" description="Grouped by player, with checkboxes" />
        </Card>
      </div>
    </div>
  );
}
