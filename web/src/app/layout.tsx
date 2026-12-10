import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./rex-fusion.css";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { THEME_INIT_SCRIPT } from "@/components/theme/themeScript";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

// Inter Tight for display headings & wordmark (variable: supports 550/600/650),
// Inter for UI & body copy, JetBrains Mono for tabular finance metrics & work-order metadata.
const display = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const ui = Inter({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

const data = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-data",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Diversified — Interactive Finance & Valuation Tutor",
  description:
    "Systematic corporate finance and valuation courses powered by a grounded RAG tutor and live A2UI financial widgets.",
  openGraph: {
    title: "Diversified — Interactive Finance & Valuation Tutor",
    description:
      "Master corporate finance and valuation with a side-by-side RAG tutor and live A2UI calculators, matrices, quizzes, and cited course slides.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#10120f" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const authEnabled = isAuthEnforced() && isWorkosAuthConfigured();

  return (
    // suppressHydrationWarning: the pre-paint script may apply dark class & data-theme before hydration.
    <html
      lang="en"
      className={`${display.variable} ${ui.variable} ${data.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-[var(--paper)] font-sans text-[var(--ink)] antialiased selection:bg-[var(--color-ink)] selection:text-[var(--color-paper)]">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <AuthProvider enabled={authEnabled}>{children}</AuthProvider>
      </body>
    </html>
  );
}
