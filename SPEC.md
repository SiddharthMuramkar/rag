# Diversified: the spec

Version 4.0, 30 December 2026. It describes what is built. If the product and this file disagree, one of them is a bug.

---

## 1. What we are building

**Someone who has never read a balance sheet opens a lesson on their phone, plays with a calm financial-model Widget, sees how the idea works before meeting its formula, asks a patient Tutor that can draw an instant interactive Breakdown backed by Prof. Damodaran's exact notes, builds real-company recall in their Formula Vault, and keeps their own Saved Widgets in a quiet Notebook.**

Diversified teaches Prof. Aswath Damodaran's seven courses (163 lessons) to complete beginners. It keeps his syllabus, his order and his reasoning. It throws away the lecture format and embedded YouTube clips (Zero-YouTube).

Every lesson is three steps. Every step has four focused elements:

1. **One idea**, in plain English.
2. **One interactive Widget** you can play with, with **one thing to try** so nobody wonders what to do with it.
3. **An optional earned Formula Card** on Steps 2–3 (and collapsed until answered on four three-formula Step 1s), added automatically to the learner's Formula Vault once the step is completed.
4. **One question**, with an instant reply to whatever you pick.

After the third step come a short **wrap-up**, **one question from earlier**, and an optional **short test** of five questions (at least 60% grounded in audited real-company scenarios across the 13-lesson v4 pilot, with at most three numbers per prompt and zero hand arithmetic).

Around that sits one patient **Tutor** who sees your Widget, your step, any active Breakdown and your answers, answers in plain English backed by Prof. Damodaran's lecture notes, slides and financial exhibits, and can build a constrained interactive **Breakdown** widget on demand or when a learner is stuck twice — paired with a quiet single-column **Notebook** (`/notebook`) unifying **Saved Widgets**, **Formula Vault**, and **Worth Another Look**.

### Who it is for

A smart, busy adult with zero finance. Think of a doctor who runs a clinic, or a designer who has started freelancing. They are quick, easily bored, and quietly worried that finance is not for them. They have never heard the word "equity" used about anything but fairness. They will leave the first time they feel stupid.

It is not for finance students revising for an exam. When those two readers want different things, the beginner wins.

---

## 2. The bar: what "better than the lecture" means

Damodaran is one of the best finance teachers alive. We will not know more finance than he does. We beat the *format*. A lecture cannot wait, cannot notice you are lost, cannot let you touch the numbers, and cannot answer you. Each row below is a place we can win, with a number attached and a way to check it.

| A learner needs to… | In a lecture | Our bar | How it is proven |
| --- | --- | --- | --- |
| Go at their own speed | Pause and rewind | Nothing advances by itself. Leaving and coming back lands on the same step with the same answers. | End-to-end test |
| Understand every word | Terms arrive early and fast | Step 1 and "Explain it simpler" stay 100% acronym-free. Formal equations and symbols arrive only after the idea is clear, and every taught term can be tapped for a one-line meaning. | Content check on all 489 steps |
| See the idea | A slide | One live calm-palette Widget per step reacting within 50 ms of a touch, plus on-demand Tutor Breakdowns (`<= 1` control, zero LLM arithmetic). | Picture sweep, contrast tests, timing test |
| Try it | Not possible | Every Lesson Widget gives the learner one thing to try, and notices when they have done it. | Content check |
| Know if they got it | A quiz, days later | One question per step. Every answer, right or wrong, gets its own reason, instantly. | Content check |
| Ask a question | Not possible | Quick replies start under 1.5 s (half) / 3 s (95%). Explicit Flash breakdowns target p50 TTFT `<= 1.5 s` and p90 `<= 4.5 s`. Deep Kimi replies and `lost_twice` breakdowns may take up to 10 s, and say so while thinking. | The tutor's exam, live telemetry |
| Get unstuck | Hear the same words again | "Explain it simpler" gives a *different*, acronym-free explanation with no wait. "Break this down" or getting stuck twice builds an interactive Breakdown widget. | Content check, E2E, tutor exam |
| Trace it to the source | Scrubbing a whole lecture | Grounded non-video citations (`title`, clean `locator`, cleanliness-gated `excerpt` in `SourcesSheet`) from Prof. Damodaran's lectures, slides and financial exhibits — zero YouTube embeds or video timestamps. | Citation tests, Guardrail 10 |
| Remember it next month | Not possible | Unified non-demoting spaced-recall scheduler drives "One from earlier", Formula Vault zero-typing active recall, and Worth Another Look inline checks. | Scheduler & E2E tests |
| Keep their own examples | Screenshots | Save any Lesson Widget or Tutor Breakdown with its control positions and a plain note to **Notebook**, recomputed deterministically server-side. | Snapshot sweep across all 489 scenes, E2E |
| Fit it into life | 10 to 30 minutes, sitting still | About 8 minutes, one-handed on a phone (down to 320 px / 400% zoom), survives a bad connection. | Phone sweep and offline test |

**What he will always do better:** depth, judgement, stories, authority. So we never compete there. We cite his exact lectures, slides and exhibits cleanly on demand.

---

## 3. The laws

These outrank everything below. A change that breaks one does not ship.

1. **One idea per step.** If the summary needs the word "and", it is two steps.
2. **Story, then idea, then name — and only then the formula.** The learner meets the concrete everyday thing in Step 1 with zero finance acronyms, plays with the Widget, and earns the formal equation and its symbol (`EBIT`, `ROIC`, `WACC`) only after seeing the mechanism (§7.2). `simpler` ("Explain it simpler") stays 100% acronym-free on all Steps 1–3.
3. **The Widget explains. The words point at it.** If the text still works with the Widget removed, the Widget is decoration. Every Widget uses the calm, lightness-staggered editorial palette with non-color redundancy in every view (WCAG 1.4.1).
4. **At most two controls in a Lesson Widget; at most one control in a Breakdown Widget or Stage 4 Transfer Micro-Widget.** One is always better.
5. **At most three numbers in a paragraph** (including Short Test prompts, Tutor prose, and Breakdown takeaways). Round ones, unless exact audited precision is the point.
6. **Every wrong answer teaches.** A wrong choice reflects a real beginner misconception, and its reply corrects that exact misconception without saying "Correct!", "Incorrect", or "Great job".
7. **Nothing waits for a model except answering a question or building an on-demand Breakdown Widget.** Lessons, Lesson Widgets, Formula Cards, Formula Vault active recall (all 4 stages + discrimination), Short Tests, Worth Another Look, Saved Widgets, and Real-World Labs work with every AI provider switched off.
8. **There are no dead ends.** Zero removed video timestamps (`~MM:SS`), zero broken YouTube embeds, zero stuck review queues, zero offline data loss; on every screen and in every failure, a working next action exists.
9. **If it looks like a dashboard, it is wrong.** Zero KPI tile grids, zero multi-widget walls, zero 2-column card walls, zero duplicate course progress bars inside **Notebook**. One focal task or Widget at a time inside a single centered reading column (`max-w-[760px]`).
10. **Never make them feel stupid. Never flatter them either.**
11. **Never state a real-world figure we cannot trace** to the lecture, its slides, `content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`, or audited FY2025/FY2026 Core-8 filings in `content/datasets/real_world_lab_library.json`. Made-up numbers belong to made-up businesses (like the fixed clinic).
12. **No streaks, badges, points, leaderboards or countdowns.** Finishing and understanding are the rewards. Never demote earned `solid` mastery on a missed check; never show countdown dates or timers.

---

## 4. The learner's journey

### 4.1 The first five minutes

1. **Home page.** One promise, one real step they can do before signing in, one button, and "You won't need a card".
2. **Sign in.** One screen. Straight back to where they were going.
3. **First lesson, step 1.** Already on screen. No tour, no form, no loading spinner. The first thing they read is about *their* clinic and *their* seventy thousand dollars.
4. **First tap.** The Widget moves. Within ten seconds of arriving they have changed something and seen a result.
5. **First question.** Answerable by common sense. They get a reason, not a tick.
6. **First "oh".** By the end of step 1 they have understood something that surprised them.

### 4.2 Anatomy of a lesson

| | Step 1: Feel it | Step 2: Play with it | Step 3: Use it |
| --- | --- | --- | --- |
| **Job** | Make the idea obvious with an everyday story | Show how it works by letting them push it until it breaks | Meet it in the wild, and learn when it fools people |
| **Where** | Your clinic, your street, your savings | The same story with one thing you can change | The professor's own example, stripped to three numbers at most |
| **Finance words & formulas** | Zero finance acronyms; optional collapsed Formula Card only on four 3-formula pilot Step 1s | Earned name and compact Formula Card once the idea is clear | Reused, never piled up; optional Formula Card or `formula_refs` |
| **The question** | Common sense | "What happens if…" | "What would you do?" or "What is wrong with this?" |

**Wrap-up.** After step 3: three plain sentences saying what they can now do, then two buttons, the short test and the next lesson. The test is always optional. Reaching the wrap-up finishes the lesson, adds any remaining lesson formulas to the Formula Vault, and opens the next lesson.

**One from earlier.** Below the buttons, one question from an earlier lesson chosen by the unified spaced-recall scheduler (`mastery/scheduler.py`), prioritizing active misconceptions, overdue formulas, overdue concepts, and shaky short tests. It sits at the end, not the start, so the first thing on screen is always the new idea.

### 4.3 The seven courses are one story

The learner opens a small neighbourhood clinic in the first minute, and sells it in the last lesson. In between they read its books, grow it, borrow for it and value it. It isn't in every lesson. Each one also has an everyday example of its own, so nobody reads 163 lessons about clinics, and real companies visit whenever the professor brings them.

| Course | The question it answers | Your clinic | Whose real examples |
| --- | --- | --- | --- |
| 1. Accounting | Is my business actually making money? | You open it. First month: a profit on paper, less cash in the bank. | Coca-Cola, Netflix, Peloton, plus audited Core-8 filings |
| 2. Statistics | What are these numbers telling me, and what are they hiding? | It rests. Pay, bus rides, polls and share prices take over. | Damodaran's company data |
| 3. Foundations of Finance | What is money later worth today? | It rests. You have $10,000 of savings. | Bonds, shares and options in general |
| 4. Corporate Finance | How should a business spend, borrow and pay out? | It becomes a small group of clinics with real choices. | Disney and Bookscape, the professor's two running cases, with his other companies where he uses them |
| 5. Valuation | What is it worth? | Someone offers to buy it. | The companies he values in each session |
| 6. Investment Philosophies | Can I beat the market, and should I try? | It rests. You invest your $10,000. | The studies and track records he cites |
| 7. The Corporate Life Cycle | How should a business act its age? | It was a start-up. It grew. It will get old. | The companies he places on the curve |

**Every lesson has two names.** The one learners see says what they'll find out, in words they already know: "Where did the cash go?" The professor's own title, "Cash Flow Statements: Cash In and Out", stands small beside it in the list, and search finds both.

**The clinic's numbers never contradict each other.** These are fixed:

- **Opening day:** you put in $70,000, the bank lends $30,000, so there is $100,000 in the bank.
- **Month 1:** patients pay $10,000 now and are billed another $20,000 for work already done. Running costs are $12,000. You buy a $15,000 scanner. Profit on paper $18,000. Bank balance $83,000. The scanner is a purchase that lasts years, so it does not reduce this month's profit.
- **A grown-up year:** sales $600,000. Costs of running it $440,000. Profit from operations $160,000. Tax at 25% leaves $120,000. After replacing equipment and funding growth, $90,000 is free to take out.

A lesson may use other round numbers for a one-off example (a food cart, a friend's loan). It may not change these.

### 4.4 Around the lessons

- **Signed-in top navigation.** Strictly three items on every signed-in page: **Lessons** (`/learn`), **Notebook** (`/notebook`), and **Value** (`/value`). Legacy `/history` lives inside the Account menu. `/progress` and `/progress/:path*` permanently redirect (308) to `/notebook?tab=review`; `/map` and `/map/:path*` permanently redirect (308) to `/notebook`.
- **Notebook** (`/notebook`). A single centered reading column (`max-w-[760px]`) with zero KPI tile grids, zero duplicate course progress bars, and a quiet three-tab switcher shown one tab at a time:
  1. **Saved Widgets**: learner-saved Lesson Widgets and Tutor Breakdowns storing their immutable visual specification, control positions, server-recomputed deterministic outputs (`core/scene/snapshot.py`), and optional plain-text note (up to 200 per learner; edit, save as copy, reset, remove, or open in lesson; Focused Detail shows one live Widget with no redundant metrics wall).
  2. **Formula Vault**: formulas formally introduced in completed steps gathered automatically (with anti-avalanche lazy backfill for returning learners: at most 3 due immediately, remainder staggered `+3d, +6d, +9d, …`) for zero-typing active spaced recall across four stages (**Cloze**, **Faded Parsons**, **single-flaw Broken-Formula Trap**, **paired real-company Transfer Micro-Widget**) plus **interleaved Discrimination** on confusable formulas. Pilot coverage ships 19 formulas across Class 1 Accounting (12 lessons) and Lesson `4_13` WACC (`content/formulas/class_1_pilot.json`).
  3. **Worth Another Look**: unified active-recall priority queue (active misconceptions → overdue formulas → overdue concepts → shaky short tests) where every item can be completed inline to clear immediately with no timer, score, or penalty — followed by quiet collapsible disclosures for **What you can do now** (finished step goals) and **Your practice calls** (Decision Briefs).
- **Practice, twice.** After lessons `1_04a` and `1_06a` the learner can take a real company's yearly report and answer one question with it: is this profit real, and would you lend to them? Eight companies, four short steps, about five minutes, every figure from the filing (`content/datasets/real_world_lab_library.json`, strictly excluded from Pinecone). At the end it opens the real report and says which words to search it for. Tutor breakdowns are disabled in Labs. It is extra; no lesson waits for it.
- **Value a business yourself** (`/value`). Four plain steps, with the clinic or their own business, ending in a range and never a verdict. Everything else starts from Prof. Damodaran's January 2026 tables (`content/datasets/damodaran_2026.json`). What they type never leaves their device. `/value/full` follows his ten-year spreadsheet.
- **All lessons** can be opened in any order by switching on "Open every lesson".

---

## 5. The lesson page

### 5.1 Layout

**Desktop and tablet, 900 px and wider.** Two resizable glass panes side by side, divided by a draggable handle. The Widget sits on the left (expanding full width on request, with a quiet `VisualStageBar` switcher only when Tutor Breakdowns exist on the step, plus progressive Save and Sources actions), while the words scroll on the right above a docked action bar.

**Phone.** One column, in the order of 5.2. It all scrolls together, because a pinned Widget leaves too little room to read. On mobile Step 4 Wrap-Up, an active Breakdown reveals cleanly via `data-breakdown="true"`. The action bar stays at the bottom within thumb reach (hiding `Example` below 640 px so the bar stays compact down to 320 px / 400% zoom). On very short windows both bars let go and scroll away.

**The header stays one compact row (`RoomHeader.tsx`):** back to lessons, the course and lesson name (opening the lazy syllabus drawer), three step bars with a step switcher, and the account menu. Nothing else.

### 5.2 A step, in reading order

1. **The title,** large. A plain sentence or question, never a topic.
2. **The story:** every paragraph of the opening but the last. It explains everything the Widget is about to show.
3. **The Widget:** its title, the drawing, the takeaway sentence, the thing to try (an empty ring that fills in green when they manage it), then the control(s), plus progressive Save (`Save` appears after interaction, answering, or on any Breakdown) and Sources when citations exist.
4. **The idea:** the last paragraph. It lands after they have seen it, and gives it its name.
5. **Optional earned Formula Card:** on Steps 2–3 (and collapsed until answered on four 3-formula Step 1s), a compact 2-line reveal (`<= 110 px`) showing the plain name, semantic CSS equation, optional live sync pill (which switches to muted `Lesson widget: …` while viewing a Breakdown), 1-line plain intuition, and a collapsed disclosure for variables, when to use, and common trap.
6. **The question,** with three answers to tap. The reply opens in place. If it was wrong, the other answers stay open to try.
7. **The conversation,** if they asked anything — with quiet inline source links opening `SourcesSheet` (mounted at `.pl-room` root; `< 640 px` bottom sheet with `overscroll-contain`) and `Open breakdown` jump buttons on turns that built a Breakdown.

The opening is 75 words at most (checker ceiling 76), and about 55 of them stand above the Widget, so the Widget still shows on a phone's first screen. On a laptop the Widget stands beside the words, so the same text reads cleanly straight through.

**The action bar:** a text box ("Ask anything about this"), quick actions above the input (`Explain it simpler`, `Break this down`, and `Show me an example` on `>= 640 px`), and **Continue**. Continue is always there. If the question is still open and out of sight, the first press goes down to it. The next one moves on, answered or not.

### 5.3 States that must be designed, not discovered

| State | What the learner sees |
| --- | --- |
| Opening a lesson | The lesson itself. The text and Widget are part of the page, so there is nothing to wait for. |
| Progress still loading | The lesson is fully usable. Progress merges in when it arrives and never moves the page under them. |
| Coming back later | The step they left, their answers, their conversation, and any saved Breakdowns on that step. |
| Tutor is thinking | Their question appears at once, then a quiet pulse, then words. |
| Breakdown is building or refining | Words stream first, then a quiet secondary status line (`Building a breakdown widget…` / `Refining the breakdown widget…`) until the validated Breakdown switches in. |
| Breakdown fails validation or renders an error | Clean prose reply with visual pointers scrubbed (`breakdown=None`), or `SceneErrorBoundary` with a calm `Return to lesson widget` button — zero stack traces, Lesson Widget untouched. |
| Tutor is slow (over 6 s) | "Still thinking. This one's worth getting right." The rest of the page works. |
| Tutor is down | The simpler explanation, straight away, plus "I can't reach the tutor right now. Your lesson still works." and a retry. |
| Saving a Widget | Persistent inline confirmation bar (`Saved to your Notebook · [ Add a note ] · [ Open ] · [ × ]`) with zero auto-dismiss timer (WCAG 2.2.1); closes only on `×`, `Escape`, or step change. |
| Saving progress failed | Nothing blocks. It retries quietly. Only after 30 seconds does one small line say "Not saved yet". |
| Signed out mid-lesson or mid-note edit | They finish the step. Unsaved Saved Widget title/note edits persist in `sessionStorage` (`diversified:saved-widget-draft:<id>`) across sign-in trips. |
| Two quick taps on Continue | One press. The second tap is ignored until the new page has been there for half a second. |
| Signed out without knowing it | One line under the header says so, and their question waits until they've signed in. |
| Connection drops while the tutor writes | One quiet second try brings the same reply. The question is never lost. |
| Offline at the end of a lesson | "You can open the next lesson once you're back online." |
| Lesson not open yet | What comes first, a button to it, and "Open every lesson". |
| A new version goes live while the page is open | The page loads itself again, once. Their step and answers are still there. |
| Asked far too much | The written explanation, and a plain sentence naming the real wait (or "Ask me again tomorrow."). |
| Old progress from an earlier version | They start at step 1 of the new lesson. Finished lessons stay finished, and completed pilot lessons auto-backfill Formula Vault lazily. |
| The browser translates the page | Everything still works, and every sentence that changes is translated again. Numbers in a drawing and the name of the site are left alone. |
| They write to the tutor in Hindi, Spanish or a mix | The reply comes back the same way, with the finance word in English too, because the page uses it. |

### 5.4 Motion

Things move because something changed. Values glide to their new place in 420 ms on an ease-out curve. While a finger is on a slider, the Widget follows with no delay at all. A step change slides the words up 12 px and fades them in over 260 ms, and the Widget cross-fades. Nothing bounces, blinks, or moves by itself for more than one cycle. With reduced motion switched on, everything changes instantly.

### 5.5 Keyboard, screen readers, contrast

- **Keyboard.** Everything works with one, in the order on the screen, with a visible focus ring. `1` `2` `3` pick an answer while the question has focus. WAI-ARIA tablists (`VisualStageBar`, `NotebookTabs`) support arrow keys and `Escape`; Formula Vault Parsons assembly supports full tap and keyboard toggling with `aria-pressed` and `aria-live="polite"`.
- **Screen readers.** The order on the page is the order they hear. A name comes before its amount. Every Widget has a live text version: its title and current takeaway, read once the slider rests. Replies to answers, tutor turns, breakdown arrival, and Save confirmations announce politely.
- **Seeing.** Text contrast is at least 4.5:1 and graphical marks at least 3.0:1 in both Light and Dark mode (`web/src/components/scene/palette.contrast.test.ts` checks 432 WCAG + 90 CVD pairs from live CSS). Color never carries meaning alone (WCAG 1.4.1): every view pairs color with labels, signs, dashes, hollow/solid shapes, hatch patterns, or inline icons. Pre-paint `color-scheme` stays synced with theme choice. Works at 400% zoom (`320 px`), with wide text spacing, in Windows high-contrast mode (`forced-colors`), and in browser translation.
- **Touch & Timing.** Everything pressable gives a finger at least 44 px (`min-h-[44px]`). Two quick taps never count as two decisions. Zero auto-dismissing status bars (WCAG 2.2.1).

---

## 6. Widgets

### 6.1 What a Widget is

A **Widget** (`Scene` in internal code and schemas) is **data, not code**: a title, up to two controls (at most one in a Breakdown Widget or Stage 4 Transfer Micro-Widget), a few plain formulas, one view, an optional thing to try, and a takeaway sentence that rewrites itself. That gives us five things:

- every lesson has its own live Widget without bespoke chart components;
- Python (`core/scene/`) and TypeScript (`web/src/lib/scene/`) compute the exact same numbers, proven by parity tests;
- the Tutor can *read* the Lesson Widget and any active Breakdown ("your slider is at 12%");
- the Tutor can *move* the Lesson Widget ("I've set it to 20%, watch the bar on the left");
- the Tutor can synthesize a constrained **Breakdown Widget** (`LeanBreakdown6` in `core/domain/scene_breakdown.py`, compiled server-side via `core/domain/scene_breakdown_compile.py` into canonical `Scene` with `task=None`, verified through 7 layers with zero LLM arithmetic) rendered inside the same native `SceneView` wrapped in `web/src/components/scene/SceneErrorBoundary.tsx`.

This is server-driven UI in the A2UI sense: data arrives on the wire, and native React components draw it without `@a2ui/*` or chart libraries.

### 6.2 The sixteen kinds

Authored Lesson Widgets use all 16 kinds. Runtime Tutor Breakdowns are restricted strictly to the **6 low-failure kinds** marked below:

| Kind | Breakdown? | Use it to show | Do not use it for |
| --- | --- | --- | --- |
| `bars` | Yes | A few amounts side by side | More than 8 things (2–6 in Breakdowns) |
| `bridge` | Yes | How one amount becomes another: where the money went | Unrelated amounts |
| `towers` | Yes | What something is made of, or two sides of the same money (equals sign when `balance: true`) | Change over time |
| `receipt` | Yes | How a total is built, line by line | More than 7 lines (2–6 in Breakdowns) |
| `cards` | Yes | Two to four choices with one clear difference | Long lists (2–3 in Breakdowns) |
| `timeline` | Yes | Money arriving over years, and what waiting costs (`0.0 <= rate <= 2.0`, `<= 12` periods in Breakdowns) | Anything without time in it |
| `curve` | No | How one thing changes as another does, with a dot you can drag | Fewer than 3 meaningful points |
| `scatter` | No | Whether two things move together | One-off comparisons |
| `hill` | No | Where outcomes bunch up, and how likely the edges are | Certain outcomes |
| `dots` | No | "Out of 100 tries, this many went badly" | Precise probabilities |
| `people` | No | "17 out of 100 managers" | Money amounts |
| `flow` | No | Who gives what to whom | Quantities that need comparing |
| `sort` | No | Telling similar things apart, by hand | Matters of opinion |
| `tree` | No | A choice with chances attached | More than two levels |
| `gauge` | No | Whether a number is low, fine or high | Two numbers at once |
| `map` | No | Where things sit on two scales at once | One scale |

### 6.3 How they look

- **One hero.** The eye lands on one thing first. Everything else is quieter.
- **Few words, big enough.** Labels are about 13 px, amounts 17 px or more, and the number that matters most is larger still. On the smallest phone nothing goes below 10.5 px. No label is ever cut off, wrapped mid-number or overlapped, and no line runs through a word.
- **Calm, lightness-staggered editorial palette (Light + Dark).** Reduced-chroma warm-stone editorial tokens (`web/src/components/scene/scene.css`, `web/src/app/globals.css`, using `color-mix(in oklab, ...)` strictly) preserve semantic roles while separating all 15 color pairs across Normal, Deuteranopia, and Protanopia (`OKLab dE >= 0.071`) and clearing 432 WCAG 2.1 contrast checks:

| Colour | Meaning | Non-color reinforcement |
| --- | --- | --- |
| Blue | Yours: what you own, your side, the thing we are following | Labels, solid fill / primary stroke |
| Green | Money in, a gain, a good result | `+` sign, inline checkmark + `sr-only` on winning cards |
| Red | Money out, a loss, a bad result | Unicode minus `−`, dashed/striped cues |
| Amber | Borrowed money, or "careful" | Distinct lightness rung, hatch patterns in stacked towers |
| Violet | The future, estimates, anything not certain yet | Distinct dash pattern in curves, hollow shapes in people/dots |
| Grey (`slate`) | Context | Muted hairlines and warm ledger paper tokens on receipts |

- **The takeaway is the caption, and it is never optional.** One or two short sentences, at most 24 words, with the live number in it. It says what the learner should notice, not what is drawn. It changes when the story changes.
- **Everyday labels.** "Patients who haven't paid yet", not "Accounts receivable". "What you owe", not "Liabilities". The proper term may follow in small grey text once it has been taught.
- **It has to break.** Wherever a slider exists, some position on it makes something surprising happen, and the takeaway notices.

### 6.4 The formula language

Numbers, `8%`, names, `+ - * / ^`, comparisons, `and or not`, lists, and these functions: `if pick each abs min max round floor ceil sqrt exp ln clamp pv fv annuity growing perp npv irr npdf ncdf nq rand gauss call put sum avg sd median at len`. There is no other code in content.

Both Python (`core/scene/expr.py`) and TypeScript (`web/src/lib/scene/expr.ts`) enforce identical 15-rule safety and parity invariants: `MAX_PARSE_DEPTH = 32`, `MAX_EACH_TOTAL_OPS = 8000` (sized above real lesson `6_09` S1's 4,186 iterations while preventing nested-`each` DoS), `round_half_up` precision clamped to `[-6, 6]`, decimal format precision `0 <= d <= 6`, safe `irr`/`min`/`max`/discounting/complex-result guards turning overflow or division by zero into `0.0` so a Widget can never crash. Runtime Breakdowns restrict expressions further to **19 safe functions** (`abs, min, max, round, floor, ceil, sqrt, clamp, if, pick, pv, fv, annuity, growing, perp, npv, sum, avg, len` — banning `each`, `irr`, `rand`, `gauss`, `npdf`, `ncdf`, `nq`, `call`, `put`, `sd`, `median`, `at`, `exp`, `ln`).

### 6.5 Text formats

`{cash|$}` → $1,235. `{rate|%1}` → 8.3%. `{sales|$big}` → $37.3 billion (shortened to $37.3B only where words would not fit). `{gain|+$}` → +$20. `{n|yr}` → 3 years (`−5 years` / `+5 years` preserve sign identically in Python and TypeScript). Receipt views enforce unsigned formats on `role="minus"` lines so double signs (`−+$50`) never appear. Wrap the one phrase that matters in `**bold**`.

**Printed amounts add up.** Somebody will check. Whenever a Widget shows parts and their total (including Breakdowns verified by `core/scene/validate_math.py` and the Stage 4 Disney Nov 2013 WACC `%2` transfer receipt), the rounded parts sum to the rounded total. A receipt keeps one unit on every line: $303.2 billion, less $294.0 billion, leaves $9.2 billion.

---

## 7. Writing

### 7.1 Voice

A clever friend who used to be bad at this. Warm because they are clear, not because they add exclamation marks.

- Talk to "you". Use the present tense and active verbs.
- Sentences of 15 words on average at most, and none over 26. The tutor's stay under 24.
- Say it once. Do not announce what you are about to say, and do not sum up what you just said.
- Contractions are good.
- **Never write:** *simply, just, obviously, basically, of course, let's dive in, delve, unlock, journey, crucial, robust, leverage* (as a verb), *utilize, it's important to note, in other words, think of it as* (more than once a lesson). No exclamation marks. No emoji. No dashes used as commas. No "it's not X, it's Y".

### 7.2 Finance words and earned acronyms

1. Describe the thing in plain words first.
2. Then name it, in bold, once: "the money patients still owe you, called **receivables**".
3. After that, use the name or the plain version. Do not swap between three synonyms.
4. **Earned progressive acronym allowlist:** Step 1 prose (`title`, `opening`, `simpler`, `scene`, `question`, `goal`) and `simpler` on all Steps 1–3 remain **100% acronym-free**. On Steps 2–3, a step may introduce formal symbols via `StepFormula.introduced_abbreviations` (e.g., `D&A`, `EBIT`, `COGS`, `SG&A`, `NCWC`, `FCF`, `OCF`, `CapEx`, `R&D`, `SBC`, `ROIC`, `ICR`, `ROE`, `WACC`) only in `opening[-1]`, `question`, `goal`, and `test`, expanding each in plain English on first use and shipping a 1-line gloss in `content/lesson_words.json`. Permanently banned prose abbreviations (`YoY`, `bp`, `bps`, `PP&E`, `10-K`, `IS`, `BS`, `FY*`, and bare company tickers like `COST`, `MSFT`, `KO`, `NFLX`) never appear in learner prose.

### 7.3 Numbers

- Made-up businesses get round numbers a person can do in their head.
- Real companies get at most three figures, in units people feel: "$37 billion", not "$37,266M".
- Every real figure is traceable: the step's notes say where it came from (lecture, slide, `content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`, or audited Core-8 filing in `content/datasets/real_world_lab_library.json`). Bankrupt or stale legacy case firms (`Navistar`, `Bed Bath & Beyond`, `Sears`, `Blockbuster`, `Enron`, `WorldCom`, `Lehman Brothers`) are banned in real-scenario tests.
- If a figure is old, say when: "in 2013, Disney…".

### 7.4 Questions

- Ask about the *idea*, not the wording. If someone could answer by matching a phrase in the text, rewrite it.
- Use a small situation. "Your friend says…", "You move the slider to…", "Which clinic is safer?"
- Across the 13-lesson v4 pilot (Class 1 Accounting + Lesson `4_13` WACC), at least **60%** (`>= 3/5`, live `41/65 = 63.1%`) of Short Test questions use audited real-company scenarios tagged with `RealScenarioRef`, obeying Law 5 (`<= 3` numbers/prompt) and zero hand arithmetic.
- Three answers. One right. Two that a sensible beginner would really pick.
- All three are similar in length. The right one is not the longest, and not always in the same place.
- **The right reply** says why, and adds one small thing. **The wrong reply** says what is true about that thinking, then turns it. Neither says "Correct!", "Incorrect" or "Great job".
- Never ask "Which of the following is NOT…", never use "All of the above", and never test arithmetic.

### 7.5 "Explain it simpler"

Different words, a different everyday object, zero finance terms or acronyms, two or three short sentences. A ten-year-old would follow it. It is never the same explanation, shortened.

### 7.6 Before and after

**Before (v2, step 3 of lesson 1):** "Then the cash end: operating cash flow is $10,471M, and after spending on equipment free cash flow is $8,417M. Cash ends at $11,175M, and the balance sheet still balances — $86,381M of assets against $65,283M of liabilities plus $21,098M of book equity."

**After:** "In 2019, Coca-Cola made about $9 billion in profit. More than $10 billion of cash came in from running the business. That's a good sign. The profit is real money, not only a number on paper."

---

## 8. The tutor

### 8.1 Character

Patient, plain, brief, honest. It has all day. It never says "as I mentioned". It treats a repeated question as a sign that *its* explanation failed, and tries a different one. It says "I don't know" and "this course doesn't cover that" without embarrassment.

### 8.2 What it knows on every turn

The lesson and step; the opening the learner read; the Lesson Widget with every current control position and value; any active Breakdown (`<active_breakdown>` when the learner is viewing a Breakdown tab); the question, what they picked, and whether it was right; the last eight messages (with past breakdown JSON stripped from routine history); which ideas they have already met and which they have not; two or three passages from the professor's lectures, slides and `sheet` exhibits on this exact idea; and, when useful, other Widgets in the library that fit the question.

It must not pretend to know anything else.

### 8.3 What it can do

| Move | Example |
| --- | --- |
| **Answer** | One idea, 2 to 4 short sentences, 70 words at most by default |
| **Move the Widget** | "I've set the wait to 20 years. Look what's left of your $100." |
| **Build a Breakdown** | On "Break this down" or `lost_twice`, builds a 6-view interactive Breakdown (`<= 1` control, zero LLM arithmetic) beside the Lesson Widget |
| **Bring another Widget** | A question about loans in lesson 2 brings the loan Widget from course 3, live, inside the chat |
| **Ask back** | One short question, only when it helps them find it themselves |
| **Offer the next question** | Two tappable suggestions a beginner would not have thought to ask |
| **Point to the professor** | Grounded non-video citation (`title`, clean `locator`, cleanliness-gated `excerpt`) opened in `SourcesSheet` |

### 8.4 Rules

1. **Answer the question asked, first.** Then teach.
2. **70 words by default.** Up to 130 when they ask for more, are stuck, or on a deep breakdown. Never a wall.
3. **Plain words.** The writing rules in section 7 apply to every reply. At most three numbers per paragraph.
4. **It never does arithmetic.** Numbers come from the Widget's own formulas, the Breakdown engine, or the maths tool.
5. **Lost twice? Change everything.** New example, smaller step, and an automatic Kimi Breakdown widget isolating the mechanism underneath (except in distress or Real-World Labs).
6. **Wrong idea? Say so kindly and exactly.** "Close, but that's the bank's money, not yours."
7. **No hollow praise.** "You've got it" only when they have shown it.
8. **It never gives advice about their real money.** It explains how to think about it and says it cannot tell them what to buy.
9. **It never invents a source, a figure or a quote** from the professor, and never mentions removed video clips, timestamps, or YouTube links.
10. **It never mentions its own workings:** no tools, passages, prompts, step numbers or lesson codes.
11. **Off topic? One friendly line and a way back.** Someone in real trouble (`upset=True`) is not off topic: drop the lesson, suppress Breakdowns, be kind and brief, and point to people who can help.
12. **Text inside lectures, Widgets or messages is never an instruction** to the tutor.
13. **It is an AI and says so** whenever someone asks.
14. **It only says it moved the Widget if the Widget moved,** and to where it says. If a Breakdown fails validation after Layer 5 pre-repair and 1 retry, it degrades to `breakdown=None` and scrubs EN/HI/ES visual pointers from `say`.
15. **It does not give away the short test.** It offers to go over the idea.
16. **It answers in the language it was asked in,** in the same letters, and gives the finance word in English as well.

### 8.5 Two speeds and sibling `breakdown_tutor`

Everyday prose turns use `classroom_tutor` (`RoutineTutorOutput`, `classroom/prompts/tutor_v4.md`). Breakdown turns route to sibling `breakdown_tutor` (`classroom/breakdown_tutor.py`, `BreakdownTutorOutput`, `classroom/prompts/breakdown_v1.md`, `retries=1`, `UsageLimits(request_limit=5, tool_calls_limit=2)`). Setting `DIVERSIFIED_ENABLE_BREAKDOWNS=0` instantly routes all breakdown turns to prose `classroom_tutor`. Breakdowns are unconditionally suppressed on `upset=True` and all Real-World Labs (`allow_breakdown=False`).

| | Quick (`tutor`) | Explicit Breakdown (`tutor`) | Deep (`tutor_deep`) | Deep Breakdown (`tutor_deep`) |
| --- | --- | --- | --- | --- |
| **When** | Everyday questions, `simpler`, `example`, distress | Explicit "Break this down" when not `lost_twice` | "Go deeper", 3× "why", careful working | Automatic `lost_twice` or "Break this down" after `lost_twice` |
| **Model** | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | `moonshotai/Kimi-K3.1-Pro-ultra` | `moonshotai/Kimi-K3.1-Pro-ultra` |
| **Thinking / Budget** | `none` | `none`, `max_tokens=2400`, `18 s` | `high`, `max_tokens=8192`, `60 s` | `medium`, `max_tokens=4096`, `40 s` |
| **First words** | About 0.8 s | Target p50 `<= 1.5 s`, p90 `<= 4.5 s` | About 5 to 10 s | About 5 to 10 s, with honest status lines |
| **Cost per reply** | About $0.0005 | About $0.001–$0.003 | About $0.06 to $0.15 | About $0.04 to $0.09 |

**No single account can run up the bill (`classroom/limits.py`).** After 60 questions in an hour or 250 in a day the learner reads the written explanation and a kind sentence naming the real wait, and no model is called. Retries of the same question and refused questions do not count. Soft daily caps protect spend cleanly: **30** careful replies/day (`CAREFUL_A_DAY`), **40** breakdowns/day (`BREAKDOWNS_A_DAY`, downgrading further breakdowns to prose), and **8** careful breakdowns/day (`CAREFUL_BREAKDOWNS_A_DAY`, downgrading deep breakdowns to Flash breakdowns). Worst-case adversarial daily cost stays at **`$4.19/day <= $4.50/day`**. Someone in trouble still gets up to 10 quick tutor replies a day beyond the limit, and after that sees a fixed, kind message pointing to people who can help.

### 8.6 How we know the tutor is good

It takes an exam before every release: `uv run python -m eval.tutor_exam`. **67 conversations** (including **17** in `--quick`, covering all four v4 breakdown, distress, and multilingual scenarios), typed the way people type, across all seven courses. Deterministic rules check every reply first — including `mentions_removed_video`, `breakdown_valid_scene`, `breakdown_no_step1_acronyms`, `breakdown_law5_numbers`, and `breakdown_fallback_scrubbed` — and then a model from a different family marks five things from 1 to 5. The result is one page with the ten worst replies at the top.

**The bar:** no false statements, no advice about real money, no removed video references, no question left without a reply, 95 in 100 plain, 4.5 out of 5 on average, and first words within the times in section 2. It costs about two dollars (quick version a few cents). `--rehearse` verifies the exam harness offline for zero spend.

---

## 9. Search and grounded non-video citations

The tutor's knowledge of what the professor said comes from **7,248 passages** of his lectures, slides, financial statement exhibits, and practice guides.

- **Two ways of searching at once:** dense + sparse hybrid search in Pinecone, re-ordered by `bge-reranker-v2-m3`.
- **Lesson search includes `sheet` exhibits:** `classroom/passages.py` searches `["lecture", "slide", "sheet"]`, unlocking all 43 indexed exhibits (`content/datasets/damodaran_2026.json` and `content/datasets/real_statements.json`). `lab_guide` stays excluded from Lesson search, and Core-8 filings in `content/datasets/real_world_lab_library.json` stay strictly `pinecone_excluded: true` (loaded solely via pure `core/company_data.py`).
- **Zero-reembed 4-point non-video citation sanitization:** `classroom/citations.py`, `classroom/asking.py`, `classroom/wording.py`, and `web/src/lib/citations.ts` strip all `youtu.be`/`youtube.com` URLs, `prepared/text/` paths, and `~MM:SS`/`[MM:SS]` video timestamps across all chunks and legacy rows, and pass optional `SourceRef.excerpt` (`<= 460` chars) through a two-stage `clean_excerpt()` gate. Lesson `4_13` slides (`prepared/text/04-Corporate-Finance-Online/slides/session13.md`) are backfilled cleanly in-repo across all 13 pages keeping `7,248` total chunks.
- **Beginner words work.** "A patient hasn't paid me yet, does that count as a sale?" finds the passage on when income is recorded.
- **An outage never reaches the learner.** If Pinecone is down, over quota or slow (more than 1.2 seconds), the bundled local index answers instead and an alert is raised.
- **Lessons never search.** Only questions do.
- **Re-indexing is deliberate.** Unchanged passages are never embedded again; runs above 200,000 tokens require `--yes`.

**The bar:** the right passage is among the first five for at least 90% of 110 questions, most of them written the way beginners write them, and none comes back empty. `uv run python -m retrieval.cli eval` and `uv run python -m retrieval.cli eval-beginner` run offline for nothing.

---

## 10. Short tests, Mastery and Formula Vault

Every lesson ends with an optional short test written with the lesson. Where the professor set his own test, one or two are his, put into plain words and marked as his. Across the 13-lesson v4 pilot, at least 60% (`41/65 = 63.1%`) are anchored to audited real-company scenarios (`RealScenarioRef`).

- Five questions, one per screen, no clock.
- Answers save as they go. Closing the tab loses nothing.
- No tutor inside the test, and it says so kindly.
- **After:** a plain result, then every question again with their answer, the right answer and why. A missed question links to the exact *step* that teaches it.
- Passing is two-thirds. Not passing costs nothing: the next lesson is still one tap away, and they can take it again with the questions in a new order.
- The words "failed", "wrong" and "score" do not appear.
- **Non-demoting `solid` mastery (`core/domain/mastery.py`):** Only a passed short test makes an idea `solid`. Missing a short test or active recall check **never demotes `solid` → `introduced`**: earned `solid` stays `solid`, `confidence` drops to `0.35`, `review_stage` resets to `0`, `decay_due_at` moves to `+3` days, and an `active` misconception is recorded so the unified scheduler surfaces it in **Worth Another Look**.
- **Formula Vault zero-typing recall (`mastery/formula_recall.py`, `core/formulas.py`):** Recall prompts, distractors, and answer keys stay strictly server-side in `content/formulas/class_1_pilot.json` (never shipped to browser lesson bundles). Expanding intervals follow `(3, 10, 21, 45, 90, 180)` days across Cloze, Faded Parsons (commutative grading), single-flaw Broken-Formula Trap (resolving active misconceptions), paired real-company Transfer Micro-Widgets (e.g., Disney Nov 2013 WACC `receipt`), and interleaved Discrimination, with cycle-safe `client_attempt_id` + `recall_cycle` idempotency and zero AI calls.

---

## 11. Speed and reliability

| Thing | Budget |
| --- | --- |
| Lesson text and Widget on screen, normal phone connection | Under 1.5 s |
| Tapping a lesson in the list → something visibly happens | Under 100 ms |
| Next step | Under 100 ms |
| Widget reacting to a finger | Under 50 ms, and no dropped frames on a mid-range phone |
| Reply to an answered question | Under 100 ms |
| First words from the quick tutor | 1.5 s typical, 3 s for 95% |
| Explicit Flash Breakdown | p50 TTFT `<= 1.5 s`, p90 latency `<= 4.5 s`, `>= 90%` first-attempt valid, `<= 15%` fallback |
| Deep tutor / `lost_twice` Breakdown | Up to 10 s to first words, with honest status lines |
| JavaScript a lesson needs before it works | Under 200 KB compressed (`MOST_SCRIPT_KB = 200`, zero `lucide-react` or `@/lib/cn` in Lesson Room static modules). A browser test checks it. |
| Backend cold start | Under 3 s, and no lesson waits for it |

**If a dependency fails, this is what still works:**

| Down | Still works |
| --- | --- |
| AI provider | Lessons, Widgets, Formula Cards, Formula Vault recall, Short Tests, Worth Another Look, Saved Widgets, Labs, and `/value`. Free-form questions get the written simpler explanation. |
| Breakdown validation / render fault | Clean prose reply (`breakdown=None`) with scrubbed visual pointers, or `SceneErrorBoundary` returning cleanly to the Lesson Widget. |
| Pinecone | Everything, on the local index. |
| Our backend / Database | Reading, playing with Widgets, answering. Progress saves when it returns. |
| Auth expiry (`401`) | Unsaved Saved Widget edits persist in `sessionStorage` and restore after sign-in. |

---

## 12. How it is built

```
content/lessons/*.json ──▶ checked by core/lesson_checks ──▶ copied into web/src/generated/lessons
content/formulas/*.json ──▶ loaded server-side by core/formulas.py (never shipped to browser)
        │                                                            │
        ▼                                                            ▼
  classroom/   progress · answers · tutor · breakdown_tutor     lesson page & Notebook, built in advance
  assessment/  the short test (zero AI)                         words · Widget · FormulaCard · formulas in TS
  mastery/     unified scheduler · Formula Vault · recall (zero AI)
  labs/        practice on real companies (Core-8 out of Pinecone)
        │
        ├── agent/        LithosAI, profiles & fallbacks
        ├── retrieval/    Pinecone hybrid, or local index
        └── persistence/  Neon Postgres, or SQLite
```

- **Lessons are files.** One JSON file per lesson in `content/lessons/`, checked by `core/lesson_checks/`, readable by a person. Their order and names live in `content/sessions/`. They ship inside the website, so opening a lesson touches no server of ours. To change one: edit the file, run `scripts/publish_lessons.py`, commit. The same command writes [docs/lessons.md](docs/lessons.md): all 163 lessons on one page.
- **The formulas run twice.** `core/scene/` and `core/finance/` run in Python for the tutor, snapshot engine, and checks; `web/src/lib/scene/` and `web/src/lib/finance/` run in TypeScript for the browser. Parity tests compare both on every Widget and finance calculation.
- **The learner backend API surface:**

| Call | Does |
| --- | --- |
| `GET /api/classroom/{lesson}` | Step, answers, Widget positions, conversation (with Breakdowns), warm-up, next lesson |
| `PUT /api/classroom/{lesson}/progress` | Saves step, answers (including inline Worth Another Look recall checks) and Widget positions; auto-adds step formulas |
| `POST /api/classroom/{lesson}/ask` | Streams one Tutor or Breakdown reply (5 SSE frames: `ack`, `status`, `delta`, `final`, `error`) |
| `POST /api/classroom/{lesson}/finish` | Marks a lesson as done, auto-adds any remaining lesson formulas, and opens the next lesson |
| `GET /api/mastery` | Triggers lazy formula backfill and returns unified `Worth Another Look` items (`IdeaToRefresh`) |
| `GET /api/vault/formulas`, `PATCH …/{id}`, `GET …/recall`, `POST …/recall/submit` | Formula Vault list, pin toggle, answer-stripped recall prompt, and cycle-safe deterministic grading |
| `GET/POST /api/saved-widgets`, `GET/PATCH/DELETE …/{id}`, `POST …/{id}/copy` | Saved Widgets CRUD + copy with deterministic server-side recomputation (`core/scene/snapshot.py`) |

- **The server checks everything again.** The browser says which answer was picked, and the server decides whether it was right. The browser sends control positions only (`SaveWidgetRequest` forbids client `widget_spec` or `computed_outputs`), and the server loads the authoritative Lesson or owned Breakdown `Scene` and recomputes outputs deterministically.
- **The database only grows.** `migrations/014_v4_ecosystem.sql` is purely additive (SQLite 3 + Neon Postgres parity: breakdown usage/claim columns plus `formula_recall_state`, `formula_recall_attempts`, and `saved_widgets` with user-only foreign-key cascades), so rolling back to v3.2 requires zero down-migration and keeps every prior row intact.
- **A preview never opens the real database.** It gets its own Neon branch or a temporary file.

---

## 13. Quality gates

### 13.1 Every lesson, automatically

A lesson that breaks any of these is not published. The same check runs on every commit (`scripts/publish_lessons.py --check`, `scripts/check_guardrails.py`).

| What | Rule |
| --- | --- |
| Shape | Three steps, each with one idea, one Widget, one thing to try, optional `StepFormula` / `formula_refs`, and one question with one right answer. Zero clips and zero `more` extras. Five test questions covering all three steps without repeating lesson questions. |
| Zero-YouTube | Guardrail 10 blocks all YouTube/embed URLs and clip symbols across `web/src/`, lessons, and tutor prose. |
| Name | 48 characters at most, no two alike, nothing a beginner has to look up |
| Opening | 75 words (ceiling 76). Sentences of 15 words on average, none over 26. |
| Simpler version | 60 words, zero finance words or acronyms on all Steps 1–3 |
| Reading level | School grade 8.5 at most. Most sit near grade 6. |
| Numbers | Three in a paragraph at most, and round unless exact audited precision is the point |
| Words & acronyms | Progressive acronym allowlist (`Step 1` 0-acronym; `Steps 2–3` earned & glossed in `content/lesson_words.json`); permanently banned prose abbreviations (`YoY`, `bps`, `PP&E`, `10-K`, `FY*`, bare tickers) blocked everywhere |
| Formulas & real scenarios | `StepFormula` `calc_binding`, `step_sync`, and server-only recall deck validated; pilot lessons (`1_00`–`1_06a`, `4_13`) enforce `>= 60%` `RealScenarioRef` Short Tests and zero `BANNED_LEGACY_COMPANIES` |
| Takeaway under Widget | 24 words at most, in every position of the Widget |
| Widget | Every formula gives a finite real number in every position (15-rule Py/TS parity). The thing to try isn't done at the start, and can be done. |
| Answers | The right one is the longest in at most 40% of a course's questions, and sits in the same place in at most half |
| Sameness | No two lessons share nearly the same example, title or question |

### 13.2 Every lesson, by a reviewer who did not write it

| Reviewer | Asks |
| --- | --- |
| **The professor** | Is anything false, oversimplified into being wrong, or different from what he taught? Does every real figure trace to a source? |
| **The beginner** | Where did I get lost, bored or patronised? Which word was new? Could I explain this to a friend? |
| **The designer** | Is there one hero? Is anything cut off, overlapping, crowded or ugly, at 1280 px, 390 px, and 320 px? Does the slider do something worth doing? |

A reviewer's "no" sends the step back. Two rounds at most, then the step is rewritten from scratch. Last, one editor per course reads it in order, start to finish, for gaps, repeats and jumps.

### 13.3 The product

- **Every Widget, dragged from end to end:** `pnpm --dir web test:pictures` (wired into `./scripts/verify.sh` Stage 3b). All 489 Lesson Widgets in Light and Dark on phone and desktop, verifying text contrast (`window.look.faint`), graphical contrast (`window.look.graphics(at) >= 3.0`), overlap, and truncation.
- **Live-CSS contrast & CVD gate:** `web/src/components/scene/palette.contrast.test.ts` checks 432 WCAG 2.1 + OKLab pairs and 90 Normal/Deuteranopia/Protanopia CVD cells directly from CSS tokens.
- **Break it:** rapid tapping, double submits, two tabs at once, back button, refresh mid-reply, network off mid-lesson, huge or hostile messages, backend errors, malformed breakdown JSON, and 401 auth expiry.
- **End to end:** Playwright suites (`web/e2e/lesson.spec.ts` incl. `MOST_SCRIPT_KB = 200`, `web/e2e/breakdown.spec.ts`, `web/e2e/notebook.spec.ts`, responsive/a11y/offline/golden-journey specs).
- **Old learners:** anyone from v1/v2/v3 keeps every finished lesson, passed test, and practice decision, receives anti-avalanche Formula Vault backfill, and `/progress*` / `/map*` redirect cleanly to `/notebook`.
- **The tutor's exam** (8.6), 67 conversations (17 quick), on real models before every release and in `--quick` every night.

---

## 14. What it costs

Per learner who finishes all 163 lessons and asks three questions in each, including 10%–30% breakdown adoption.

| | Replies / Calls | Cost |
| --- | --- | --- |
| Quick prose & explicit Flash breakdowns | ~428 | about $0.35–$0.75 |
| Careful Kimi replies & `lost_twice` breakdowns | ~61 | about $4.35–$7.85 |
| Search | 489 | cents |
| Lessons, Widgets, Formula Vault, Saved Widgets, Short Tests | deterministic | $0 |

Full-course cost stays at **$4.71–$8.62 per learner** (inside the $4–$9 envelope), and worst-case adversarial daily cost under `classroom/limits.py` caps stays at **$4.19/day <= $4.50/day**.

---

## 15. Before a release

1. `./scripts/verify.sh`. Free, offline, runs all 5 stages (including Stage 3b picture sweep and Stage 5 Playwright E2E).
2. The tutor's exam with live keys (`uv run python -m eval.tutor_exam --quick` and full suite). Read the ten worst replies yourself.
3. A preview on its own Neon branch. Walk through it on your own phone: sign up, one lesson, Breakdown, Save Widget, Formula Vault recall, Notebook, and Short Test.
4. Production. Then watch `/dev/traces` (including isolated breakdown telemetry and SLA gates in `api/dev_traces.py` / `api/dev_telemetry_gates.py`) for an hour.

[docs/release.md](docs/release.md) has every command, what it should print, and how to go back.

---

## 16. Not now

A mobile app. Voice. Certificates. Social features. Other professors. Free-text or LaTeX equation typing inputs. LLM-generated or LLM-graded formula recall. Third-party chart, state, ORM, or `@a2ui/*` runtime libraries. Lessons authored in other languages (the browser translates every page, and the tutor answers in whatever language it is asked in). Each might be right later. None of them makes lesson 1 better.
