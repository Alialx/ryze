/** Part of a written answer and the numbers of the records that support it. */
export interface CitedPassage {
  text: string;
  numbers: number[];
}

// One or more markers in a row: [1], [1][3] or [1, 3].
const MARKERS = /((?:\s*\[\d+(?:\s*,\s*\d+)*\])+)/;
const SENTENCE_END = /[.!?]["'”’)]*$/;
// A space between sentences, but not after "vs." and similar.
const SENTENCE_BREAK = /(?<=[.!?]["'”’)]*)(?<!\b(?:vs|etc|e\.g|i\.e)\.)\s+(?=["'“‘(]?[A-Z0-9])/;

/**
 * Splits a paragraph at its source markers, so each passage carries the records behind it.
 * Sentences with no marker are left out: nothing uncited is shown. Stops after maxSentences.
 */
export function citedPassages(answer: string, maxSentences: number): CitedPassage[] {
  const parts = answer
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    // "first [1], and" reads as "first,[1] and": numbers sit after punctuation.
    .replace(new RegExp(`${MARKERS.source}\\s*([.,;:!?]+)`, "g"), "$2$1")
    .split(MARKERS);
  const passages: CitedPassage[] = [];
  let sentences = 0;

  // Even parts are text; the odd part after each one is its markers.
  for (let index = 0; index < parts.length; index += 2) {
    const texts = parts[index].trim().split(SENTENCE_BREAK).filter(Boolean);
    const numbers = [...new Set((parts[index + 1]?.match(/\d+/g) ?? []).map(Number))];
    const previous = passages.at(-1);

    // The rest of a sentence whose marker came earlier in it.
    if (previous && !SENTENCE_END.test(previous.text) && texts.length > (numbers.length ? 1 : 0)) {
      previous.text = `${previous.text} ${texts.shift()}`;
      if (SENTENCE_END.test(previous.text)) sentences += 1;
    }
    if (sentences >= maxSentences) break;

    const text = texts.at(-1);
    if (!text || !numbers.length) continue;
    passages.push({ text, numbers });
    if (SENTENCE_END.test(text)) sentences += 1;
    if (sentences >= maxSentences) break;
  }
  return passages;
}
