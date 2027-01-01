import { Pill } from "@/components/home/parts";
import type { DraftSummary } from "@/lib/drafting";

export function ResultPill({ result }: { result: DraftSummary["result"] }) {
  if (!result) return null;
  return result === "win" ? (
    <Pill colors={{ background: "--success-tint", text: "--success-text" }}>Win</Pill>
  ) : (
    <Pill colors={{ background: "--danger-tint", text: "--danger-text" }}>Loss</Pill>
  );
}
