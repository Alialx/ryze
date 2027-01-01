import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Satoshi is self-hosted from public/fonts (download it from Fontshare).
// If the files are missing, headings fall back to Mona Sans from Google Fonts.
const SATOSHI_FILES = ["Satoshi-Regular.woff2", "Satoshi-Medium.woff2"];
const fontsDir = path.join(process.cwd(), "public", "fonts");
const hasSatoshi = SATOSHI_FILES.every((file) => existsSync(path.join(fontsDir, file)));

if (!hasSatoshi) {
  console.warn(
    `[ryze] Satoshi font files not found in public/fonts (${SATOSHI_FILES.join(", ")}). ` +
      "Using Mona Sans for headings instead.",
  );
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Champion, item and ability pictures in patch notes; mirrored in api/app/services/patch_notes.py
  images: {
    minimumCacheTTL: 60 * 60 * 24 * 31, // these pictures never change under the same address
    remotePatterns: [
      new URL("https://ddragon.leagueoflegends.com/cdn/**"),
      new URL("https://cmsassets.rgpub.io/sanity/images/**"),
    ],
  },
  // The Whiteboard and Library pages became Media; old links still work, and keep their ?file= or ?tab=
  redirects: async () =>
    [
      { source: "/app/whiteboard/:path*", destination: "/app/media/:path*" },
      { source: "/app/library/vods", destination: "/app/media" },
      { source: "/app/library/:folder", destination: "/app/media?tab=files" },
      { source: "/app/library", destination: "/app/media" },
    ].map((redirect) => ({ ...redirect, permanent: false })),
  turbopack: {
    resolveAlias: {
      "heading-font": hasSatoshi ? "./app/fonts/satoshi.ts" : "./app/fonts/mona-sans.ts",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
