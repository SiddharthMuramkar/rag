// The bar on top of a lesson or a practice: the way back, its name, and one short bar for every page.

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import type { Place } from "@/lib/lessonMemory";

export interface RoomHeaderProps {
  back: { href: string; text: string; label: string };
  title: ReactNode;
  pagesLabel: string;
  /** None while it's closed. */
  pages: ReadonlyArray<{ place: Place; label: string; done: boolean }>;
  at: Place;
  onGo: (to: Place) => void;
  /** Where signing in again should bring them back to. */
  returnTo: string;
}

export function RoomHeader({ back, title, pagesLabel, pages, at, onGo, returnTo }: RoomHeaderProps) {
  return (
    <header className="pl-head">
      <Link href={back.href} className="pl-back" aria-label={back.label}><ArrowLeft size={18} aria-hidden="true" /><span>{back.text}</span></Link>
      <div className="pl-name">
        <h1 data-course-content=""><b>{title}</b></h1>
        {pages.length ? (
          <nav className="pl-steps" aria-label={pagesLabel}>
            {pages.map((p) => <button key={p.place} type="button" aria-label={p.label} aria-current={at === p.place ? "step" : undefined} data-done={p.done} onClick={() => onGo(p.place)}><i aria-hidden="true" /></button>)}
          </nav>
        ) : null}
      </div>
      <div className="pl-tools"><AuthOrThemeSlot variant="studio" returnTo={returnTo} /></div>
    </header>
  );
}
