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
