import { Check } from "lucide-react";
import { COURSE_OUTLINE } from "@/generated/courseOutline";
import { OUTCOMES, OUTCOMES_COPY } from "@/copy/landing";
import { AbbrevText } from "./AbbrevText";
import { CARD_CLASS, LandingSection } from "./Section";

function outcomeFor(trackId: string): string {
  const outcome = OUTCOMES[trackId];
  if (!outcome) throw new Error(`Missing landing outcome for class ${trackId}`);
  return outcome;
}

export function Outcomes() {
  return (
    <LandingSection id="outcomes" heading={OUTCOMES_COPY.heading} intro={OUTCOMES_COPY.intro}>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {COURSE_OUTLINE.map((track) => (
          <li key={track.id} className={CARD_CLASS} data-testid="outcome">
            <p data-course-content className="text-[13.5px] font-semibold text-[var(--muted)]">
              <AbbrevText text={track.title} />
            </p>
            <p className="mt-2 flex gap-2.5 text-[16px] leading-[1.6] text-[var(--ink)]">
              <Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-[var(--positive)]" />
              <span>{outcomeFor(track.id)}</span>
            </p>
          </li>
        ))}
      </ul>
    </LandingSection>
  );
}
