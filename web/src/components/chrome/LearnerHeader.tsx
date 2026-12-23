// The one header on every signed-in page outside a lesson: the name, Lessons, Progress and the account menu.

import "@/components/look/look.css";
import "./learner-header.css";
import Link from "next/link";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { BRAND, NAV } from "@/copy/strings";
import { LESSONS_HREF, PROGRESS_HREF } from "@/lib/links";

export interface LearnerHeaderProps {
  /** The page they're on, when it's one of the two in the header. */
  current?: "lessons" | "progress";
  /** Where signing in again should bring them back to. */
  returnTo: string;
}

export function LearnerHeader({ current, returnTo }: LearnerHeaderProps) {
  return (
    <header className="pl pl-head learner-head">
      <Link href="/" className="learner-name" aria-label={BRAND.homeLabel}><DiversifiedLogo compact /></Link>
      <nav className="learner-nav" aria-label={NAV.mainLabel}>
        <Link href={LESSONS_HREF} aria-current={current === "lessons" ? "page" : undefined}>{NAV.lessons}</Link>
        <Link href={PROGRESS_HREF} aria-current={current === "progress" ? "page" : undefined}>{NAV.progress}</Link>
      </nav>
      <div className="pl-tools"><AuthOrThemeSlot variant="studio" returnTo={returnTo} /></div>
    </header>
  );
}
