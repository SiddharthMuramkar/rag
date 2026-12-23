// The picture test. It looks at the pictures of every lesson as a learner could see them, and says what is wrong.
//
//   pnpm --dir web test:pictures               every lesson and practice, in every position, on four screens
//   pnpm --dir web test:pictures 4_18 7_       only these, by the start of their names
//   pnpm --dir web test:pictures --quick       fewer positions, two screens, dark mode only
//   pnpm --dir web test:pictures --site=http://127.0.0.1:3000        a site that is running already
//   pnpm --dir web test:pictures --browser=/usr/bin/google-chrome    another browser than Playwright's own
//
// It ends with exit code 0 when nothing is wrong, and 1 otherwise.

import { parseArgs } from "node:util";
import { checkPictures } from "./check.mjs";
import { lessonsToCheck } from "./lessons.mjs";
import { accepted, describe, worthTelling } from "./report.mjs";
import { buildIsOld, startSite } from "./site.mjs";

const count = (n, thing) => `${n} ${thing}${n === 1 ? "" : "s"}`;

/** Says how far the run is every twenty seconds, with a guess of the time that is left. */
function progress(total) {
  const started = Date.now();
  let [done, told] = [0, started];
  return () => {
    done += 1;
    if (done === total || Date.now() - told < 20_000) return;
    told = Date.now();
    const minutes = Math.ceil(((told - started) / done) * (total - done) / 60_000);
    console.log(`... ${done} of ${total}, about ${count(minutes, "minute")} to go`);
  };
}

async function run() {
  const options = { quick: { type: "boolean" }, site: { type: "string" }, browser: { type: "string" } };
  const { values: { quick, site, browser }, positionals: starts } = parseArgs({ options, allowPositionals: true });
  const lessons = lessonsToCheck(starts);
  if (!lessons.length) throw new Error(`No lesson or practice has a name that starts with ${starts.join(" or ")}.`);

  const own = site ? null : await startSite();
  if (own && buildIsOld()) console.log('Careful: the drawing code changed after the site was built, so these are the old pictures. "pnpm --dir web build" brings the new ones.');
  const practices = lessons.filter(({ name }) => name.startsWith("lab.")).length;
  const what = [[lessons.length - practices, "lesson"], [practices, "practice"]].filter(([n]) => n).map(([n, thing]) => count(n, thing)).join(" and ");
  console.log(`Looking at the pictures of ${what}${quick ? ", quickly" : ""}.`);

  const [faulty, known, oneMore] = [[], new Set(), progress(lessons.length)];
  try {
    await checkPictures({
      lessons, quick, site: site ?? own.address, browserPath: browser,
      onLesson: ({ name }, found) => {
        const faults = worthTelling(found);
        if (faults.length) console.log(`\n${describe(name, faults)}`);
        if (faults.length) faulty.push(faults.length);
        found.map(accepted).filter(Boolean).forEach((entry) => known.add(entry));
        oneMore();
      },
    });
  } finally {
    own?.stop();
  }

  for (const { lesson, step, why } of known) console.log(`\nKnown and accepted: ${lesson}, step ${step}. ${why}`);
  const total = faulty.reduce((sum, n) => sum + n, 0);
  console.log(total ? `\n${count(total, "thing")} to look at, in ${faulty.length} of ${what}.` : "\nNothing is wrong.");
  return total ? 1 : 0;
}

run().then((code) => { process.exitCode = code; }, (error) => {
  const noBrowser = error.message.includes("Executable doesn't exist");
  console.error(noBrowser ? 'The test browser isn\'t installed yet. Run "pnpm --dir web exec playwright install chromium" once, then try again.' : error.message);
  process.exitCode = 1;
});
