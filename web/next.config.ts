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
  // VODs moved to the Whiteboard page; old links still work
  redirects: async () => [{ source: "/app/library/vods", destination: "/app/whiteboard", permanent: false }],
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
