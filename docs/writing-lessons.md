# Writing lessons

Each of the 163 lessons is one file: `content/lessons/<name>.json`. The website, the tutor and the short test all use it. To change a lesson:

1. Edit its file.
2. Run `uv run python scripts/publish_lessons.py`. It checks every lesson, which takes a few seconds. If nothing is wrong, it updates the copies the website is built from.
3. Look at the pictures (see below).
4. Commit the lesson together with the files the command changed. Learners see it after the next deploy.

When a lesson breaks a rule, the command says which rule and where, and writes nothing. CI runs the same check.

| Command | What it does |
| --- | --- |
| `uv run python scripts/publish_lessons.py` | Checks everything, then publishes. |
| `uv run python scripts/publish_lessons.py 4_18` | Checks one lesson. The start of its name is enough. |
| `uv run python scripts/publish_lessons.py 4_18 --says` | Also prints the line under each picture at every stop of its control. |
| `uv run python scripts/publish_lessons.py --check` | Checks everything and changes nothing. |

An `ERROR` has to be fixed. So does `MISSING`, which means the course lacks a lesson, or no lesson explains a word. A `warn` is advice: follow it, or have a reason not to.

**Look at it.** Run the site on your machine (README, "Run it on your own machine") and open `http://localhost:3000/dev/pictures?only=4_18&at=start`. Change `start` to `done` for the moment the goal is reached, and to `high` for the far end of each control. Then open the lesson itself at `/learn/session.<name>` and make the window as narrow as a phone.

**Let the computer look too.** `pnpm --dir web test:pictures 4_18` moves every control of the lesson's pictures from end to end, on four screens, and says in plain sentences where words touch, are cut off, have a line through them or are too faint to read. On a small computer (two cores), one lesson takes about ten seconds and all of them about 15 minutes, or 5 with `--quick`, which looks at fewer screens and positions. Run `pnpm --dir web build` and `pnpm --dir web exec playwright install chromium` once before the first time.

**Don't edit** `web/src/generated/lessons/`, `web/src/generated/lesson-outline.json`, `web/src/generated/lesson-words.json`, `web/src/test/fixtures/scene-values.json` or [`docs/lessons.md`](lessons.md), which is every lesson on one page. The command writes them.

The checker counts words and works out formulas. It can't tell whether a lesson is true, clear or interesting. You have to.

## Who it's for

A bright adult with no finance background: a doctor, a nurse, a shop owner. They've never read a balance sheet. They're on a phone, after work, a bit tired. A wall of numbers or three new words in a row makes them feel stupid, and they leave. Write the way a kind, sharp friend explains something across a kitchen table.

The bar: someone who does the lesson understands the lecture's main ideas better than someone who sat through the lecture, in a fifth of the time.

## What a lesson is

A file has four parts: `session_id` (`session.` and the name of the file), three `steps`, two to four extras in `more`, and five questions in `test`.

Each step has one idea, one picture, one thing to try in it, one question and one clip. A learner reads it in this order: the title, every paragraph of the opening but the last, the picture, the last paragraph, the clip, the question. On a laptop the picture stands beside the words, so the paragraphs also have to follow each other.

- **Step 1** starts from something they already know. Its first paragraph has no finance words.
- **Step 2** builds on it, and usually gives the idea its proper name.
- **Step 3** uses it for real, ideally on the professor's own example with his own numbers.

To choose the three ideas, read the whole lecture and ask: what should a beginner be able to *do* after this? The steps must carry the lecture's own main points. Smaller points go into the extras. Look at the lessons before and after, so you don't teach the same thing twice.

## The parts of a step

| Field | What goes in it | Limit |
| --- | --- | --- |
| `title` | A sentence or question a person would say: "The scanner lasts five years. So does its cost." Never a topic, like "Understanding depreciation". | 60 characters |
| `concept_ids` | One to four ids from `content/concepts/`. | |
| `opening` | Two paragraphs, sometimes three. First a small situation with something at stake, or a puzzle. It must explain everything the picture shows, because the picture comes next. The last paragraph comes after the picture and says what they saw: the idea, and its name if it needs one. | 75 words, with at most about 55 before the last paragraph. Sentences of 15 words on average, none over 26 |
| `simpler` | What the tutor says when they tap "Explain it simpler". A completely different everyday situation, tiny numbers, no finance words, and the same logic all the way through. | 60 words, no sentence over 26 |
| `scene` | The picture. It has its own section below. | |
| `question` | A new situation that can only be answered by using the idea. Three `choices`: one right, and two mistakes a smart beginner would really make. | 48 words |
| `goal` | "You can…" and something they couldn't do ten minutes ago. | 160 characters |
| `notes` | For the tutor, never shown. Where each number comes from, how the professor puts it, what a curious learner might ask next. | 120 words |
| `clip` | The stretch of the lecture where he explains this idea. | 35 to 170 seconds |

**Numbers.** At most three in a paragraph, and round: "about $9 billion".

**Finance words.** Explain first, then name, in bold, once: "That yearly slice is called **depreciation**." One or two new names in a step. No abbreviations, not even after the full name. A formula is a sentence: "profit divided by sales". When you use a word from an earlier lesson, add a few words of reminder: "your equity, the part that's yours".

**Answers.** Keep the three about the same length, 12 words or fewer, and put the right one in a different place each time. Every choice gets a `reply` of 45 words or fewer. The right one starts with "Right." and says why. A wrong one starts with what's sensible about it, then shows what it misses, and sends them back to the picture if it can: "Slide the loan up and watch your part." No verdicts ("Incorrect") and no praise ("Great job").

**Extras** (`more`). Other good points from the same lecture, each with a `title`, a `text` of 25 to 60 words and a `clip` of 25 to 240 seconds.

**Test** (`test`). Five questions, with at least one for each `step`. New situations again, never the lesson's own question with new numbers. Any arithmetic must be doable in your head. Set `"his_own": true` on a question adapted from one of the professor's own.

## One complete step

This is step 2 of `1_02_income_statements`.

```json
{
  "step": 2,
  "title": "The scanner lasts five years. So does its cost.",
  "concept_ids": ["concept.depreciation_amortization", "concept.capex_and_reinvestment"],
  "opening": [
    "You paid $15,000 for the scanner in one go. But it'll help you treat patients for years.",
    "If you counted the whole cost this month, the month would look terrible, and the next five years would get a scanner for free. So accountants share the cost across the years it's useful. That yearly slice is called **depreciation**."
  ],
  "simpler": "You buy a $60 coat and wear it for three winters. It really costs you $20 a winter. The shop took the $60 on day one, but one winter didn't use up the whole coat.",
  "scene": {
    "title": "Share the scanner's cost",
    "controls": [
      {"type": "slider", "id": "years", "label": "How long will it last?", "min": 1, "max": 10, "step": 1, "start": 5, "fmt": "yr"}
    ],
    "view": {
      "kind": "timeline",
      "count": "years",
      "value": "15000/years",
      "tone": "violet",
      "fmt": "$",
      "total_label": "The scanner's full price"
    },
    "say": [
      {"when": "years==1", "text": "Used up in one year, so that year carries **all $15,000**."},
      {"when": "years>=8", "text": "Spread that thin, each year carries only **{15000/years|$}**. Profit looks better, but will it really last that long?"},
      {"text": "It helps for {years|yr}, so each year carries **{15000/years|$}** of its cost."}
    ],
    "task": {"text": "Get each year's share of the cost below $2,000.", "done": "15000/years<2000"}
  },
  "question": {
    "prompt": "A delivery firm buys a $30,000 van that will work for five years. It counts the whole price as this year's cost. Next year its profit jumps. Should the owner celebrate?",
    "choices": [
      {
        "text": "No. Next year it has to pay for the van again.",
        "reply": "The van is bought and paid for, so no more money goes out for it. What's left to settle is which years should carry the cost. All five of them use the van.",
        "correct": false
      },
      {
        "text": "No. Next year gets to use the van for free.",
        "reply": "Right. The van works as hard next year, but none of its cost is counted then. Share the $30,000 over five years and the jump disappears.",
        "correct": true
      },
      {
        "text": "Yes. Higher profit means the firm is doing better.",
        "reply": "It often does. But here the firm may be delivering the same parcels as before. All that changed is which year carries the van. Share its cost out, as you did with the scanner, and compare again.",
        "correct": false
      }
    ]
  },
  "goal": "You can explain why a big purchase is counted a little at a time.",
  "notes": "Session 2: operating expenses help only this year; capital expenses bring benefits over many years, sit on the balance sheet as an asset and are written off over its life. Straight-line depreciation: 15,000 / useful life.",
  "clip": {"video_id": "Q8wKr1QDSwg", "start": 139, "end": 201, "title": "Session 2: The Income Statement"}
}
```

The slider's `id` is `years`, so every formula can use `years`. Each bar is `15000/years` tall. The first entry of `say` whose `when` is true is the line under the picture. The page ticks off the task when its `done` becomes true.

## Voice

Plain words, short sentences, one idea in each. Mix the lengths, so it doesn't read like a list of orders. Say "you". Use contractions. Aim for something a 12-year-old can read, without talking down. The checker measures it: openings and simpler versions should read near school grade 6, and 8.5 is the limit.

These make a text sound like a machine wrote it, so leave them out:

- "It's not X, it's Y", "Here's the thing", "That's where X comes in", "Think of it as".
- Lists of three for the rhythm, a question answered by one word in every paragraph, a punchline at the end of each one.
- "Simply", "just", "basically", "of course". Hype and praise. Exclamation marks. Dashes as punctuation.
- Openings that start with "In this lesson", "Imagine", "Let's" or "Have you ever".

American spelling. Words that work everywhere: "apartment", not "flat". "Owners" before "shareholders", "sales" before "revenue".

His opinions belong to him: "Prof. Damodaran thinks…". Don't add your own. Write in your own words. You may quote him once in a lesson, in 12 words or fewer.

## Truth

- Numbers about real companies, countries and markets come only from the lecture, his slides or his data, or are worked out from those. Say in `notes` which. Give the year when he does: "in 2013".
- Invented numbers belong only to invented things: your clinic, a bakery, a friend.
- Work out every number again before you publish: openings, replies, test answers, and what the picture shows at both ends of each control.
- You may simplify. Never teach something that a later lesson has to take back. If you leave out a complication that matters, put it in `notes`.

**Where to look**

| You need | It's in |
| --- | --- |
| His lecture, word for word | The lesson's `transcript_path` in `content/curriculum/corpus_sources.json` |
| His slides | Its `slide_path`, in the same place |
| His own test questions and answers | `prepared/text/<course>/postclass/` |
| A lecture's YouTube id, exact title and length | `transcripts/INDEX.csv` |

To find the seconds for a clip, search the lecture for the idea. (`--source-kind slide` or `sheet` searches his slides or his data the same way.)

```bash
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli search "why a big purchase is spread over years" \
  --session session.1_02_income_statements --source-kind lecture
```

Each result is a passage with a link that opens the video there. Its exact first and last second are in `content/lectures/passage_times.json`, under the passage's name. (Run `RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest` once first.) Start where a sentence starts, end where the thought ends, and listen to it.

**Your clinic** is the business the learner owns through the whole course. Its numbers never change:

- **Opening day:** $70,000 of your savings and a $30,000 bank loan make $100,000.
- **Month one:** $30,000 of work ($10,000 paid now, $20,000 billed), $12,000 of running costs, a $15,000 scanner. Profit $18,000. Bank balance $83,000.
- **A grown-up year:** sales $600,000, running costs $440,000, profit from operations $160,000. Tax of 25% leaves $120,000. Put $30,000 back in, and $90,000 is free to take out.
- **What its money costs:** the owners want 12% a year. The bank charges 6%, or 4.5% after the tax saving. Mixed 70/30 that's 9.75%, "about 10%".
- **A second clinic:** costs $200,000 to open and brings in $30,000 a year after tax, which is 15%.

When an investor helps (classes 3 and 6), you have $10,000 to invest.

## Pictures

The picture must be the explanation. Cover up the words: the picture, its line and its control should still teach the idea. The learner changes one thing, and something they didn't expect happens. If moving the control makes no interesting difference, it's the wrong picture.

On a phone the picture comes before the words. So the step's title, the picture's title, its first line and its controls must make sense to someone who has read nothing else. Name the person or thing ("Maya's bakery"), never "she" or "the company" out of nowhere.

| Field of `scene` | What goes in it |
| --- | --- |
| `title` | What we're looking at. |
| `controls` | One is best, two is the limit. Start each where the ordinary case is, so the surprise is something they do. |
| `values` | Numbers you use more than once, worked out in order: `{"id": "cost", "formula": "15000/years"}`. |
| `view` | The drawing: one of the kinds below. |
| `say` | The line under the picture: what it *means* right now, in 20 words or fewer, with the key part in bold. Give the moment they reach the goal its own line, and the surprising end of the control another. The last entry has no `when`. |
| `task` | One thing to try, as a result to reach, in 14 words or fewer. It can't be true at the start, and reaching it should show them the idea. |

**Controls**

- A slider: `{"type": "slider", "id": "loan", "label": "Borrow from the bank", "min": 0, "max": 90000, "step": 10000, "start": 30000, "fmt": "$"}`. Add `"stops": [0, 0.12, 0.2, 0.4]` when it should only visit chosen values. It must then begin, end and start on one of them.
- A switch: `{"type": "switch", "id": "broken", "label": "It breaks on day two", "start": false}`. In a formula it's 1 or 0.
- A choice: `{"type": "pick", "id": "rule", "label": "Count the sale when…", "options": [{"value": "work", "label": "You do the work"}, {"value": "paid", "label": "You get paid"}], "start": "work"}`.

**Colors** (`tone`) always mean the same thing: `blue` yours or the main thing, `green` money in or a gain, `red` money out or a loss, `amber` borrowed or be careful, `violet` the future or a guess, `slate` everything else.

**Labels** are one to four words. Longer ones wrap or collide on a phone. The drawing finds each label a free spot by itself, so never change a number a little to make room for a word: equal amounts must look equal.

### The kinds

The three pictures of a lesson shouldn't all be the same kind. The exact fields of each are in `core/domain/scene.py` and `core/domain/scene_cards.py`. To see one in use, search `content/lessons/` for `"kind": "hill"`.

| `kind` | Use it for | What's inside |
| --- | --- | --- |
| `bars` | Comparing 2 to 6 amounts | `items`, and maybe a `line` to compare with or `groups` for a shared heading |
| `bridge` | Where the money went: start, ups and downs, end | `start`, up to 5 `moves` (minus for down), `end_label` |
| `towers` | What something is made of, or two stacks that must balance | 1 to 4 `towers` of 1 to 5 `parts`, the first on top. Add `"balance": true` when two towers are two sides of one thing, such as what a shop owns and who paid for it: an equals sign then stands between them while they match |
| `curve` | How one thing changes as another grows | `x` and `y` axes, up to 4 `lines` (`y` is a formula of `x`), `dots` (with a `tone` of their own if they need one), `zones`, and `drag` with the id of the slider a dot follows |
| `timeline` | Money over years | `count`, `value` (a formula of `i`, the year), `first` (0 to start today). With a `rate`, faded tops show what waiting costs |
| `scatter` | Whether two things go together | `x` and `y` axes, `spots` or a `cloud`, and a `fit` line |
| `hill` | Where outcomes bunch up | `axis`, 1 to 3 `hills` (`mean`, `sd`), a `shade`, `marks` |
| `dots` | 100 possible outcomes, split into good and bad | `count`, `value` (a formula of `i`), `axis`, `split`, `low_label`, `high_label` |
| `people` | "17 in every 100" | 1 to 4 `groups` with a `count`, and an `icon`: `person`, `coin`, `shop` or `dot` |
| `flow` | Who gives what to whom | 2 to 5 `nodes` with an `icon`, and `arrows` between their ids. Of two arrows between the same cards, the first one listed goes over the top |
| `sort` | Putting facts where they belong. It needs no control | 2 to 4 `buckets`, and 5 or 6 `cards` that each say `why` |
| `cards` | 2 to 4 options side by side | `cards`. The one whose `win` is true lights up |
| `tree` | A decision, or chances that end in one average | `root`, and 2 or 3 `branches` with up to 3 `twigs` |
| `gauge` | One number on a scale from danger to fine | `value`, `label`, `lo`, `hi`, up to 5 `zones`, `marks` |
| `receipt` | A total built line by line | 2 to 9 `lines` with a `role`: `plus`, `minus`, `sub` or `total` |
| `map` | Two questions at once | `x` and `y` (`label`, `low`, `high`), four `corners` (top left, top right, bottom left, bottom right), and `points` whose `x` and `y` run from 0 to 1 |

Some that work well: what waiting costs is a `curve` of `pv(100,r,x)` with a dot to drag. Spreading your money is a `hill` that narrows as the number of companies grows. How much to borrow is a `curve` with a lowest point to find. A required return is a `towers` of the safe rate plus an extra for risk.

Icon names are in `web/src/components/scene/icons.tsx`.

## Formulas

A formula is short text. It can use the ids of the controls and of any `values` above it. A sum without an answer, such as dividing by zero, gives 0.

- Sums: `+ - * / ^ ( )`. `5%` means 0.05.
- Conditions: `< > <= >= == !=`, `and`, `or`, `not`, `if(condition, a, b)`.
- By choice: `pick(rule, "work", 20000, "paid", 0)`. Inside JSON, write each quote mark as `\"`.
- Lists: `[1,2,3]`, or `each(i, 1, 10, 100*i)` to build one.
- Numbers: `min max abs round floor ceil sqrt exp ln clamp sum avg sd median at len`.
- Money: `pv(amount,rate,years)`, `fv(amount,rate,years)`, `annuity(amount,rate,years)`, `growing(amount,growth,rate,years)`, `perp(amount,rate,growth)`, `npv(rate,[flows from today])`, `irr([flows])`, `call(price,strike,years,rate,volatility)`, `put(price,strike,years,rate,volatility)`.
- Chance: `ncdf npdf nq`, and `rand(i)` and `gauss(i)`, which give everyone the same picture.

`x` is the place along a `curve`. `i` counts the bars of a `timeline` and the dots of `dots` and `cloud`: 1, 2, 3 and so on.

## Numbers in text

Write `{formula|format}` in `say` and in the words that belong to one bar, part, dot, card or line. It doesn't work outside the picture, or in the names of the picture, its controls, axes and zones. The checker tells you when it's in the wrong place. The `fmt` of a control, an axis or a view takes the same formats.

| Format | Shows | Format | Shows |
| --- | --- | --- | --- |
| `$` | $12,500 | `n` | 1,200 |
| `$2` | $4.25 | `n1` | 3.4 |
| `$big` | $9.2 billion | `x` | 2.5× |
| `$bigs` | $9.2B, for tight places | `yr` | 5 years, 1 year |
| `%` | 8%, from 0.08 | `s` | words, from `if` or `pick` |
| `%1` | 8.4% | `+$`, `+%`, `+n` | +$20: a plus sign for gains |
| `$m` | $1,188 million | `$b` | $303.0 billion |

In a receipt, give every line the same unit with `$m` or `$b`. "$303 billion, less $294 billion, leaves $9.2 billion" looks like a mistake to somebody who adds it up.

## Words people can tap

`content/lesson_words.json` holds the one-line meaning of each finance word:

```json
"depreciation": {"also": [], "say": "The slice of a big purchase that counts as a cost each year, until the whole price has been counted."}
```

`also` lists other spellings, such as the plural. The first step that shows the word in bold in its `opening` is the one that explains it. In every other step, a learner can tap the word to see its meaning. If no step shows it in bold, the check fails.

## Adding a lesson

The course's own list of lessons is in `content/sessions/`, so a new lesson needs an entry there first (recipe 2 in `CHANGE-RECIPES.md`). Its `title` is what the professor calls it. Its `name` is what learners see, so it has to make sense to someone who hasn't taken the lesson: "Where did the cash go?" instead of "Cash flow statements". At most 48 characters. Then add its file here under the same name, and publish.

## Reviewing a lesson

Someone who didn't write it should review it. Assume something is wrong and go looking. Read it four times, as four different people, and print the lines under its pictures with `--says`.

**The professor. Is it true, and is it his?**

- Check every number, name and claim against his lecture, slides or data. Work out every sum again.
- Is each line under the picture true at its own stop, not only at the ends?
- Would someone who watched the lecture afterwards be surprised by something important that's missing?
- Does he really explain this idea in the clip, with a clean start and end?
- Is the right answer the only one a thoughtful person could defend?

**The beginner. Forget everything you know about finance.**

- Read only the title and the picture first, as on a phone. Do they make sense already?
- Which word stopped you? Which sentence did you read twice? Where did it skip a step?
- Could you answer the question by thinking? Could you answer it *without* understanding, by matching words or picking the careful-sounding one? Then it's too easy.
- Is "simpler" really simpler, and does its logic hold all the way?
- Explain the idea to a friend in one sentence. If you can't, the step has failed.

**The designer. Look at the pictures, on a laptop and on a phone.**

- Does the eye go to one thing first? Is anything cut off, overlapping, crowded or empty, at the start or at the far end?
- Do the colors mean what they should?
- Does moving the control make something happen that a beginner wouldn't expect? Does the thing to try lead straight to it?
- Is this the best picture for the idea, or only an acceptable one?

**The editor. Read it aloud in your head.**

- Cut every word that isn't working. Fix rhythm that has gone flat.
- Take out anything that sounds machine-made.
- Would a person say this title out loud?

Fix small things. When an idea, a picture or a question is weak, write it again from scratch instead of polishing it.
