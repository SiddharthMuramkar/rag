"use client";

// The Liquid Glass account menu on public pages, with quick links back to lessons, progress, or history.

import type { ReactElement } from "react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";

function BookOpenIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </svg>
  );
}

function BarChartIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      <path d="M18 17V9" />
      <path d="M13 17V5" />
      <path d="M8 17v-3" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}

const ICONS: Record<"lessons" | "progress" | "history", () => ReactElement> = {
  lessons: BookOpenIcon,
  progress: BarChartIcon,
  history: HistoryIcon,
};

export type MenuLinks = ReadonlyArray<{
  id: keyof typeof ICONS;
  label: string;
  href: string;
}>;

export default function LearnerMenu({ links }: { links: MenuLinks }) {
  const items = links.map((link) => {
    const Icon = ICONS[link.id];
    return { ...link, icon: <Icon /> };
  });
  return <AuthNavControl variant="studio" extraMenuItems={items} />;
}
