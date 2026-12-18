import { TRY_LESSON } from "@/copy/landing";
import { ClosingCta } from "./ClosingCta";
import { CourseSection } from "./CourseSection";
import { Faq } from "./Faq";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { SampleLesson } from "./sample/SampleLesson";
import { LandingSection } from "./Section";
import { SiteFooter } from "./SiteFooter";

/** Crisp 5-section editorial storefront inside <main data-public-surface>, followed by the site footer. */
export function LandingPage() {
  return (
    <>
      <main
        id="main-content"
        tabIndex={-1}
        data-public-surface=""
        className="flex-1 focus:outline-none"
      >
        <Hero />
        <LandingSection
          id="try-a-lesson"
          eyebrow={TRY_LESSON.eyebrow}
          heading={TRY_LESSON.heading}
          intro={TRY_LESSON.intro}
          className="pt-2 pb-14 sm:pt-4 sm:pb-20"
        >
          <SampleLesson />
        </LandingSection>
        <HowItWorks />
        <CourseSection />
        <Faq />
        <ClosingCta />
      </main>
      <SiteFooter />
    </>
  );
}
