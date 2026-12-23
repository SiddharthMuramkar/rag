// The bar at the top of every public page: home, the lesson list, and who you are.

import "@/components/look/look.css";
import "./site.css";
import Link from "next/link";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { SITE } from "@/copy/landing";
import { BRAND, NAV } from "@/copy/strings";
import { CURRICULUM_HREF, LESSONS_HREF, PROGRESS_HREF, signInHref } from "@/lib/links";
import { HeaderAccount } from "./HeaderAccount";
import type { MenuLinks } from "./LearnerMenu";

const SIGN_IN = { label: NAV.signIn, href: signInHref(LESSONS_HREF) };
const MENU: MenuLinks = [
  { id: "lessons", label: SITE.yourLessons, href: LESSONS_HREF },
  { id: "progress", label: NAV.progress, href: PROGRESS_HREF },
];

export function SiteHeader({ at }: { at?: "courses" | "login" }) {
  return (
    <header className="pl-head site-head">
      <Link href="/" className="site-logo" aria-label={BRAND.homeLabel}><DiversifiedLogo compact /></Link>
      <nav aria-label={NAV.mainLabel}>
        <Link href={CURRICULUM_HREF} className="site-link" aria-current={at === "courses" ? "page" : undefined}>{SITE.courses}</Link>
      </nav>
      <div className="pl-tools"><HeaderAccount darkMode={SITE.darkMode} signIn={at === "login" ? null : SIGN_IN} menu={MENU} /></div>
    </header>
  );
}
