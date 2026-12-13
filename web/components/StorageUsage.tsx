"use client";

import { TriangleAlert } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { useStorageUsage } from "@/lib/api";

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
  return `${Math.ceil(bytes / 1e3)} KB`;
}

/** Stored media against the 10 GB R2 free plan, with a warning from 80%. */
export function StorageUsage() {
  const { data, isPending, isError } = useStorageUsage();

  if (isPending) return <Skeleton className="h-16 w-full rounded-inner" />;
  if (isError) {
    return <p className="text-sm text-muted-foreground">Storage usage is not available right now</p>;
  }

  const percent = Math.min(100, (data.used_bytes / data.limit_bytes) * 100);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4 text-sm tabular-nums">
        <p>
          {formatBytes(data.used_bytes)} of {formatBytes(data.limit_bytes)} used
        </p>
        <p className="text-muted-foreground">
          {data.backend === "r2" ? "Cloudflare R2" : "Local folder"}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-purple transition-[width] duration-1000 ease-glide motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </div>
      {data.warning && (
        <p role="alert" className="flex items-center gap-2 text-sm">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          Storage is almost full. Going over 10 GB on R2 costs money.
        </p>
      )}
    </div>
  );
}
