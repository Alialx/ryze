import { Mona_Sans } from "next/font/google";

// Fallback heading font when the Satoshi files are missing (see next.config.ts).
export const headingFont = Mona_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-heading-face",
  display: "swap",
});
