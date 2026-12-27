/** Where the signed-in app lives. "/" is the landing page and "/access" the access code screen. */
export const APP_ROOT = "/app";
export const PATCHES_PATH = `${APP_ROOT}/patches`;
export const ACCESS_PATH = "/access";

export const LIBRARY_FOLDERS = [
  { slug: "scrims", label: "Scrims" },
  { slug: "matches", label: "Matches" },
  { slug: "opponents", label: "Opponents" },
  { slug: "players", label: "Players" },
  { slug: "draft", label: "Draft" },
  { slug: "patch-notes", label: "Patch notes" },
] as const;

export function folderLabel(slug: string): string {
  const folder = LIBRARY_FOLDERS.find((f) => f.slug === slug);
  if (folder) return folder.label;
  const words = slug.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Whether a navigation link is the current page. pathname is null until the URL is known. */
export function isActivePath(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  // Home is the parent of every other page, so it only matches exactly.
  if (href === APP_ROOT) return pathname === APP_ROOT;
  // VODs are kept on the Whiteboard page.
  if (href === `${APP_ROOT}/whiteboard` && pathname.startsWith(`${APP_ROOT}/vods/`)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}
