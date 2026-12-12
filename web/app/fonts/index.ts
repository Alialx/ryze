import { Inter, JetBrains_Mono } from "next/font/google";
// "heading-font" points to ./satoshi.ts or ./mona-sans.ts, chosen in next.config.ts.
import { headingFont } from "heading-font";

export const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const fontVariables = [inter.variable, jetbrainsMono.variable, headingFont.variable].join(" ");
