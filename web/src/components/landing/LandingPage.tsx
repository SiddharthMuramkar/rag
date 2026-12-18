import { ClosingCta } from "./ClosingCta";
import { Comparison } from "./Comparison";
import { CourseSection } from "./CourseSection";
import { Faq } from "./Faq";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { Outcomes } from "./Outcomes";
import { SiteFooter } from "./SiteFooter";
import { WhoFor } from "./WhoFor";
import { WhyFinance } from "./WhyFinance";

/** The landing sections in plan order, inside the page's <main>, then the footer. */
export function LandingPage() {
  return (
    <>
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <Hero />
        <WhoFor />
        <CourseSection />
        <Comparison />
        <HowItWorks />
        <Outcomes />
        <WhyFinance />
        <Faq />
        <ClosingCta />
      </main>
      <SiteFooter />
    </>
  );
}
