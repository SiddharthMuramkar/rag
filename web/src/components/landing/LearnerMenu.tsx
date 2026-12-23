"use client";

// The account menu, with the way back to lessons at the top.

import { BarChart3, BookOpen } from "lucide-react";
import { AuthNavControl } from "@/components/auth/AuthNavControl";

const ICONS = { lessons: BookOpen, progress: BarChart3 };

export type MenuLinks = ReadonlyArray<{ id: keyof typeof ICONS; label: string; href: string }>;

export default function LearnerMenu({ links }: { links: MenuLinks }) {
  const items = links.map((link) => {
    const Icon = ICONS[link.id];
    return { ...link, icon: <Icon size={15} /> };
  });
  return <AuthNavControl variant="studio" extraMenuItems={items} />;
}
