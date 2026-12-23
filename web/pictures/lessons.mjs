// The pictures to look at: those of every published lesson, and of every practice with the company it is about.

import { readdirSync, readFileSync } from "node:fs";

const LESSONS = new URL("../../content/lessons/", import.meta.url);
const PRACTICES = new URL("../src/generated/labs/", import.meta.url);

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const namesIn = (folder) => readdirSync(folder).filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -".json".length)).sort();

/** What the gallery needs to draw a lesson: its pictures, each with the number of its step. */
const drawable = (name, steps) => ({ name, session_id: name, steps: steps.map(({ step, scene }) => ({ step, scene })) });

/** The lessons and practices whose names start with one of `starts`, or all of them. */
export function lessonsToCheck(starts = []) {
  const lessons = namesIn(LESSONS).map((name) => drawable(name, read(new URL(`${name}.json`, LESSONS)).steps));
  const labs = readdirSync(PRACTICES, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const practices = labs.flatMap((lab) => namesIn(new URL(`${lab}/`, PRACTICES)).map((company) => {
    const { steps, decision } = read(new URL(`${lab}/${company}.json`, PRACTICES));
    return drawable(`${lab}/${company}`, [...steps, { step: steps.length + 1, scene: decision.recap }]);
  }));
  return [...lessons, ...practices].filter(({ name }) => !starts.length || starts.some((start) => name.startsWith(start)));
}
