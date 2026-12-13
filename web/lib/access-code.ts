/**
 * Access codes look like RYZE-J07-K4QX9: a 4-letter prefix, a label (letters, then
 * 2 digits) and 5 random characters. The database makes them in create_access_codes.
 */
const PREFIX_LENGTH = 4;
const LABEL_LENGTH = 3;
const MAX_LABEL_LENGTH = 8;
const SECRET_LENGTH = 5;

/** Tidies typed or pasted text and adds the dashes, so people can type only the characters. */
export function formatAccessCode(text: string): string {
  const cleaned = text
    .trim()
    .toUpperCase()
    .replace(/[\s_–—]+/g, "-")
    .replace(/[^A-Z0-9-]/g, "");
  const parts = cleaned.split(/-+/);
  const rest = parts.slice(2);
  let [prefix = "", label = ""] = parts;
  let secret = rest.join("");
  if (prefix.length > PREFIX_LENGTH) {
    label = prefix.slice(PREFIX_LENGTH) + label;
    prefix = prefix.slice(0, PREFIX_LENGTH);
  }
  // Without a dash after it, the label ends at its second digit.
  const overflow = rest.length === 0 && label.match(/^([A-Z]+\d{2})(.+)$/);
  if (overflow) [, label, secret] = overflow;
  return [prefix, label.slice(0, MAX_LABEL_LENGTH), secret.slice(0, SECRET_LENGTH)].filter(Boolean).join("-");
}

export function isCompleteAccessCode(code: string): boolean {
  return /^[A-Z]{4}-[A-Z]+\d{2,}-[A-Z0-9]{5}$/.test(code);
}

/** The characters in each group, padded with empty strings for the boxes still to fill. */
export function accessCodeBoxes(code: string): string[][] {
  const [prefix = "", label = "", secret = ""] = code.split("-");
  const pad = (text: string, length: number) => Array.from({ length: Math.max(length, text.length) }, (_, n) => text[n] ?? "");
  return [pad(prefix, PREFIX_LENGTH), pad(label, LABEL_LENGTH), pad(secret, SECRET_LENGTH)];
}
