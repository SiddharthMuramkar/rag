import type { Metadata } from "next";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { StartButton } from "@/components/landing/StartButton";
import { LOST } from "@/copy/lost";
import { BRAND } from "@/copy/strings";

export const metadata: Metadata = {
  title: `${LOST.missingTitle} · ${BRAND.name}`,
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="pl site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="site-read outline-none">
        <h1 className="pl-title">{LOST.missingTitle}</h1>
        <p className="pl-text">{LOST.missingText}</p>
        <div className="site-ways"><StartButton /></div>
      </main>
      <SiteFooter />
    </div>
  );
}
