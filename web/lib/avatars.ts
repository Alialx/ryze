/** Profile pictures and team logos, mirroring api/app/services/images.py. The API has the final say. */

/** Static placeholders in public/avatars. The first is the default. */
export const PLACEHOLDER_AVATARS: readonly string[] = Array.from({ length: 8 }, (_, n) => `/avatars/a${n + 1}.svg`);
export const DEFAULT_AVATAR = PLACEHOLDER_AVATARS[0];

export const IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Why a picked picture can't be used, or null when it can. */
export function imageProblem(file: { type: string; size: number }): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "Use a PNG, JPEG or WebP picture.";
  if (file.size === 0) return "That picture is empty.";
  if (file.size > MAX_IMAGE_BYTES) return "Pictures must be 2 MB or smaller.";
  return null;
}

/** Up to two letters for an avatar without a picture: "Night Owls" becomes "NO". */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => Array.from(word)[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return letters || "?";
}
