import { HERO } from "@/copy/landing";
import { LandingCtas } from "./CtaLinks";
import { HeroShowcase } from "./hero/HeroShowcase";

export function Hero() {
  return (
    <section aria-labelledby="hero-heading" className="px-5 pb-14 pt-12 sm:pt-16">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col items-center text-center">
        <h1
          id="hero-heading"
          className="max-w-[18ch] font-display text-[clamp(34px,5.4vw,60px)] font-semibold leading-[1.05] tracking-[-0.035em] text-[var(--ink)]"
        >
          {HERO.title}
        </h1>
        <p className="mt-5 max-w-[40rem] text-[clamp(17px,1.6vw,20px)] leading-[1.6] text-[var(--ink-2)]">
          {HERO.lead}
        </p>
        <LandingCtas className="mt-8 justify-center" />
      </div>
      <div className="mx-auto mt-12 w-full max-w-[1120px]">
        <HeroShowcase />
      </div>
    </section>
  );
}
