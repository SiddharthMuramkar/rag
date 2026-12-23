import type { Metadata } from "next";
import { STEPS } from "@/components/value/questions";
import { ValuePage } from "@/components/value/ValuePage";
import { BRAND } from "@/copy/strings";
import { VALUE } from "@/copy/value";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { lessonHref } from "@/lib/links";

export const metadata: Metadata = {
  title: `${VALUE.title} · ${BRAND.name}`,
  description: VALUE.metaDescription,
  robots: { index: false, follow: false },
};

const titleOf = (id: string) => COURSE_CATALOG.flatMap((course) => course.lessons).find((l) => l.id === id)?.name ?? "";

export default function Page() {
  return <ValuePage lessons={STEPS.map(({ lesson }) => ({ title: titleOf(lesson), href: lessonHref(lesson) }))} />;
}
