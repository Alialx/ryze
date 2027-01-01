import type { Citation, SavedAskAnswer } from "./api.ts";
import { APP_ROOT, fileHref } from "./nav.ts";

export interface NumberedCitation {
  number: number;
  citation: Citation;
}

/** The drawing a citation points at, from its id: "drawing:<id>". */
export function drawingId(citation: { citation_id?: string }): string | null {
  return citation.citation_id?.startsWith("drawing:") ? citation.citation_id.slice("drawing:".length) : null;
}

/** The blank board a citation points at: "board:<id>". Boards belong to no file. */
export function boardId(citation: { citation_id?: string }): string | null {
  return citation.citation_id?.startsWith("board:") ? citation.citation_id.slice("board:".length) : null;
}

/** Where a citation leads: a VOD opens at its second, with the drawing if it is one; boards open; other files open on the Media page; unlinked tasks open their row. */
export function citationHref(
  citation: Pick<Citation, "source_id" | "source_kind" | "vod_seconds"> &
    Partial<Pick<Citation, "citation_id" | "kind" | "action_item_id">>,
): string {
  if (citation.kind === "action_item" && citation.action_item_id && !citation.source_id) {
    return `${APP_ROOT}#task-${citation.action_item_id}`;
  }
  const board = boardId(citation);
  if (board) return `${APP_ROOT}/media/boards/${board}`;
  if (!citation.source_id) return `${APP_ROOT}/media`;
  if (citation.source_kind === "vod") {
    const drawing = drawingId(citation);
    const time = citation.vod_seconds != null ? `?t=${citation.vod_seconds}${drawing ? `&drawing=${drawing}` : ""}` : "";
    return `${APP_ROOT}/vods/${citation.source_id}${time}`;
  }
  return fileHref(citation.source_id);
}

/** Records read as the same source: a task, drawing or board is itself; notes share their file and, for VODs, the second. */
function sourceKey(citation: Citation): string {
  if (citation.kind === "action_item" || drawingId(citation) || !citation.source_id) return citation.citation_id;
  return `${citation.source_id}|${citation.vod_seconds ?? ""}|${citation.label}`;
}

/** Numbers an answer's sources from 1 in reading order. Claims citing the same source share its number. */
export function numberCitations(claims: SavedAskAnswer["claims"]): {
  sources: NumberedCitation[];
  byClaim: NumberedCitation[][];
} {
  const numbered = new Map<string, NumberedCitation>();
  const byClaim = claims.map((claim) => {
    const cited = new Set<NumberedCitation>();
    for (const citation of claim.citations) {
      const key = sourceKey(citation);
      const source = numbered.get(key) ?? { number: numbered.size + 1, citation };
      numbered.set(key, source);
      cited.add(source);
    }
    return [...cited].sort((a, b) => a.number - b.number);
  });
  return { sources: [...numbered.values()], byClaim };
}

/** Whether the answer was written by the AI model: its claims read together as one paragraph. */
export function isAiWritten(answer: SavedAskAnswer): boolean {
  return (answer.answered_by === "model" || answer.answered_by === "cache") && !answer.insufficient_evidence;
}

/** AI answers start with the answer itself; every other answer has a lead line, or is only that line. */
export function leadLine(answer: SavedAskAnswer): string | null {
  return isAiWritten(answer) ? null : answer.answer;
}

/** The answer as plain text for the clipboard, without sources or numbers: a paragraph, or one record a line. */
export function answerText(answer: SavedAskAnswer): string {
  return [leadLine(answer), ...answer.claims.map((claim) => claim.statement)]
    .filter(Boolean)
    .join(isAiWritten(answer) ? " " : "\n");
}
