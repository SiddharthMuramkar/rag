import { WHO_FOR } from "@/copy/landing";
import { CARD_CLASS, LandingSection } from "./Section";

export function WhoFor() {
  return (
    <LandingSection id="who-for" heading={WHO_FOR.heading} intro={WHO_FOR.intro}>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {WHO_FOR.items.map((item) => (
          <li key={item.title} className={CARD_CLASS}>
            <h3 className="font-display text-[18px] font-semibold text-[var(--ink)]">{item.title}</h3>
            <p className="mt-2 text-[15.5px] leading-[1.6] text-[var(--ink-2)]">{item.body}</p>
          </li>
        ))}
      </ul>
    </LandingSection>
  );
}
