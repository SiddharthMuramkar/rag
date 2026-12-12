import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./rex-fusion.css";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { CourseProgressSession } from "@/components/studio/CourseProgressSession";
import { NativeNavigationBridge } from "@/components/studio/NativeNavigationBridge";
import {
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  THEME_INIT_SCRIPT,
} from "@/components/theme/themeScript";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

// Inter Tight for display headings & wordmark (variable: supports 550/600/650),
// Inter for UI & body copy, JetBrains Mono for tabular finance metrics & work-order metadata.
const display = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-display-face",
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

const SITE_TITLE = "Diversified — Learn Finance, Step by Step";
const SITE_DESCRIPTION =
  "Understand accounting, cash flow, investing, and business valuation through 7 interactive courses and 45 guided lessons based on Prof. Aswath Damodaran's NYU Stern curriculum — with a patient personal tutor, hands-on visual models, and real exam checks.";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR_LIGHT },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR_DARK },
  ],
};

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Diversified",
  },
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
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
      <body className="min-h-dvh antialiased">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <AuthProvider enabled={authEnabled}>
          <CourseProgressSession />
          <NativeNavigationBridge />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
