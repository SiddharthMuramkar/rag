import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { THEME_INIT_SCRIPT } from "@/components/theme/themeScript";

// Newsreader for headings, Plus Jakarta Sans for UI, JetBrains Mono for numbers and IDs.
// All three are variable fonts, so no weight list is needed.
const editorial = Newsreader({
  subsets: ["latin"],
  variable: "--font-editorial",
  display: "swap",
});

const ui = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

const data = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-data",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Ragbot Research Terminal",
  description:
    "Grounded answers from the Damodaran course corpus, with cited slides, lectures and interactive finance widgets.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the pre-paint script may add the dark class before hydration.
    <html
      lang="en"
      className={`${editorial.variable} ${ui.variable} ${data.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
