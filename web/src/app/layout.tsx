import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { THEME_COLOR_LIGHT, THEME_INIT_SCRIPT } from "@/components/theme/themeScript";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/copy/landing";
import { NAV } from "@/copy/strings";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

// One font for everything: Inter, cut down to the weights and letters the site uses. Titles only sit closer together.
// It ships with the site (SIL OFL, see ./fonts), so a build never waits for Google. To make the file again:
//   fonttools varLib.instancer <inter-latin-wght-normal.woff2 from @fontsource-variable/inter> wght=400:700 -o i.ttf
//   pyftsubset i.ttf --unicodes='*' --layout-features=kern,tnum,calt,ccmp,locl,mark,mkmk,case --flavor=woff2
const inter = localFont({ src: "./fonts/inter-latin-400-700.woff2", weight: "400 700", variable: "--font-ui", display: "swap" });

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
      className={inter.variable}
      suppressHydrationWarning
    >
      <head>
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
