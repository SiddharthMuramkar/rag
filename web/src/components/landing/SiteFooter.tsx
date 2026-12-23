// The end of every public page: where to go, and the two lines that say what this is and whose work it is based on.

import Link from "next/link";
import { ATTRIBUTION, DISCLAIMER, FOOTER, SITE } from "@/copy/landing";
import { CURRICULUM_HREF } from "@/lib/links";

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <nav aria-label={SITE.footerLabel}>
        <Link href={CURRICULUM_HREF}>{SITE.courses}</Link>
        <Link href="/privacy">{FOOTER.privacy}</Link>
        <Link href="/terms">{FOOTER.terms}</Link>
      </nav>
      <p>{DISCLAIMER}</p>
      <p>{ATTRIBUTION}</p>
    </footer>
  );
}
