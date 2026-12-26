import type { Metadata } from "next";
import { Suspense } from "react";
import { PictureGallery } from "@/components/dev/PictureGallery";

export const metadata: Metadata = { title: "Pictures · Diversified", robots: { index: false, follow: false } };

export default function PicturesPage() {
  return (
    <Suspense
      fallback={
        <main
          id="main-content"
          tabIndex={-1}
          className="min-h-dvh bg-[var(--canvas)] p-4 text-[var(--ink)] outline-none"
        />
      }
    >
      <PictureGallery />
    </Suspense>
  );
}
