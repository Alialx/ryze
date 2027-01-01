/** Where the signed-in app lives. "/" is the landing page and "/access" the access code screen. */
export const APP_ROOT = "/app";
export const PATCHES_PATH = `${APP_ROOT}/patches`;
export const ACCESS_PATH = "/access";

/** A file's details on the Media page. */
export function fileHref(sourceId: string): string {
  return `${APP_ROOT}/media?file=${encodeURIComponent(sourceId)}`;
}

/** Whether a navigation link is the current page. pathname is null until the URL is known. */
export function isActivePath(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  // Home is the parent of every other page, so it only matches exactly.
  if (href === APP_ROOT) return pathname === APP_ROOT;
  // VODs are kept on the Media page.
  if (href === `${APP_ROOT}/media` && pathname.startsWith(`${APP_ROOT}/vods/`)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}
