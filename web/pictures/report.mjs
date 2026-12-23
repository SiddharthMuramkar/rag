// Says what is wrong, in sentences anyone can follow.

import { ACCEPTED } from "./plan.mjs";

/** One lesson can have the same fault on every screen. After this many lines the rest is only counted. */
const MOST = 12;

/** The entry of the accepted list that a fault belongs to, if there is one. */
export const accepted = (fault) => ACCEPTED.find(({ lesson, step, says }) => fault.lesson === lesson && fault.step === step && fault.says.includes(says));

/** The faults worth telling about: not the accepted ones, and one that shows in several positions only once. */
export function worthTelling(found) {
  const faults = new Map();
  for (const fault of found.filter((one) => !accepted(one))) {
    const key = [fault.step, fault.screen.name, fault.mode, fault.says].join(" | ");
    if (faults.has(key)) faults.get(key).others += 1;
    else faults.set(key, { ...fault, others: 0 });
  }
  return [...faults.values()].sort((a, b) => a.step - b.step);
}

const sentence = ({ step, screen, mode, position, others, says }) => {
  const where = `${screen.name}${mode ? ` in ${mode} mode` : ""}`;
  const when = `${position.name}${others ? ` and in ${others} other position${others > 1 ? "s" : ""}` : ""}`;
  return `  ${step ? `Step ${step}` : "One of its steps"}, ${where}, ${when}: ${says}`;
};

/** What is wrong with one lesson, and where to see it. */
export function describe(name, faults) {
  const see = name.startsWith("lab.") ? "" : `   (to see it: /dev/pictures?only=${name}&at=${faults[0].position.at})`;
  const more = faults.length > MOST ? [`  And ${faults.length - MOST} more like these.`] : [];
  return [`${name}${see}`, ...faults.slice(0, MOST).map(sentence), ...more].join("\n");
}
