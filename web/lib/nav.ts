/** Where the signed-in app lives. "/" is the landing page and "/access" the access code screen. */
export const APP_ROOT = "/app";
export const ACCESS_PATH = "/access";

export const LIBRARY_FOLDERS = [
  { slug: "scrims", label: "Scrims" },
  { slug: "matches", label: "Matches" },
  { slug: "opponents", label: "Opponents" },
  { slug: "players", label: "Players" },
  { slug: "draft", label: "Draft" },
  { slug: "patch-notes", label: "Patch notes" },
] as const;

// The sidebar's VODs link opens the library filtered to VOD files.
export const VOD_FOLDER = { slug: "vods", label: "VODs" } as const;

export function folderLabel(slug: string): string {
  const folder = [...LIBRARY_FOLDERS, VOD_FOLDER].find((f) => f.slug === slug);
  if (folder) return folder.label;
  const words = slug.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const VODS_PATH = `${APP_ROOT}/library/${VOD_FOLDER.slug}`;

/** Whether a navigation link is the current page. pathname is null until the URL is known. */
export function isActivePath(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  // Home is the parent of every other page, so it only matches exactly.
  if (href === APP_ROOT) return pathname === APP_ROOT;
  // VODs has its own link, so Library doesn't light up with it.
  if (href === VODS_PATH && pathname.startsWith(`${APP_ROOT}/vods/`)) return true;
  if (href === `${APP_ROOT}/library` && pathname.startsWith(VODS_PATH)) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}
