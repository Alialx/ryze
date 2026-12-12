import localFont from "next/font/local";

// Heading font when public/fonts has the Satoshi files (see next.config.ts).
export const headingFont = localFont({
  src: [
    { path: "../../public/fonts/Satoshi-Regular.woff2", weight: "400", style: "normal" },
    { path: "../../public/fonts/Satoshi-Medium.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-heading-face",
  display: "swap",
});
