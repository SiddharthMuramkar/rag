import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";
import "./rex-fusion.css";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { THEME_COLOR_LIGHT, THEME_INIT_SCRIPT } from "@/components/theme/themeScript";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/copy/landing";
import { NAV } from "@/copy/strings";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

// Local SIL OFL fonts (see ./fonts) so builds never wait on Google Fonts:
// Inter Tight for display headings & wordmark, Inter for UI & body copy,
// JetBrains Mono for tabular finance metrics & metadata.
const display = localFont({
  src: "./fonts/inter-tight-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-display-face",
  display: "swap",
});

const ui = localFont({
  src: "./fonts/inter-latin-400-700.woff2",
  weight: "400 700",
  variable: "--font-ui",
  display: "swap",
});

const data = localFont({
  src: "./fonts/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  variable: "--font-data",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://shipped-it.dev"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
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
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content={THEME_COLOR_LIGHT} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <a href="#main-content" className="skip-link">
          {NAV.skipToContent}
        </a>
        <AuthProvider enabled={authEnabled}>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
