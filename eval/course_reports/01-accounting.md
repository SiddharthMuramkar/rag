# Course 1 (Accounting) Rebuild Note

**Status:** Ready for you to try on branch `feat/rebuild-pedagogy` (not deployed; live site untouched).

## What changed

Accounting was rebuilt from **6 rushed lessons (24 steps)** into **8 paced lessons (34 hands-on steps)** so a complete beginner can start with everyday intuition and finish able to read real company filings in their own words:

1. **First Look: What Accounting Actually Records** (4 steps) — Coffee-shop shoebox receipts, **an accountant is a historian**, the three plain questions (*own*, *owe*, *made*), and opening Coca-Cola's filing.
2. **Cash vs. Profit: Why Bank Cash and Profit Disagree** (4 steps) — Unpaid customer tabs, buying ovens vs. spreading their cost over years, gift cards, shelf inventory, and Netflix's cash burn.
3. **The Income Statement: How Profit Is Built Layer by Layer** (5 steps) — Peloton sales to gross profit, running costs, Coca-Cola interest and bottom-line profit, margin waterfalls, and one-time vs. growth losses.
4. **The Balance Sheet: What a Company Owns, Owes, and Actually Built** (5 steps) — Short-term vs. long-term items at Coca-Cola, why assets equal claims at historical cost, working capital, why Peloton's negative book equity isn't bankruptcy, and goodwill/intangibles.
5. **The Cash Flow Statement: Following Every Dollar** (4 steps) — Operations, investing, and financing cash buckets, Netflix operating cash flow and spending on content/gear, free cash flow vs. EBITDA, and life-cycle cash patterns.
6. **How the Three Financial Statements Lock Together** (4 steps) — Tracing one sale and machine purchase across all three statements, Coca-Cola profit flowing into equity and closing cash, the working-capital cash trap, and the equipment roll-forward.
7. **Fixing Accounting Distortions Like an Analyst** (4 steps) — Treating research & development like a lasting asset, converting long-term leases into debt, and checking Peloton's stock-based pay.
8. **Judging Any Real Company With Ratios and Filings** (4 steps) — Short-term bill-paying checks (Coca-Cola), long-term debt survival (Netflix), returns on capital and turnover, and reading Netflix's full three statements together.

Across the whole course:

- **One idea at a time in plain words:** Every step begins with an everyday situation (like a coffee shop or bike shop), introduces finance words only after explaining them, and uses **bold text sparingly** for new terms and one-line takeaways worth keeping.
- **You act before moving on:** Every step pairs the explanation with an active check (predict/guess first, sort cards into buckets, or find/fill/adjust numbers on Coca-Cola, Netflix, or Peloton statements). "Continue" stays locked until you try it or click *"Show me the answer"* (which marks that idea to come back later).
- **Real statements & exact math:** 12 steps put real Coca-Cola, Netflix, and Peloton numbers in front of you in statement layout; every total and ratio is computed in Python rather than guessed by the AI.
- **Finding why you got stuck:** Pressing *"I don't understand"* opens a quick check to find whether the blocker was an unfamiliar word, the numbers, a missing earlier step, or needing an example from your own world — and offers a guided side-step back to an earlier concept when needed.
- **Spaced warm-ups & non-repeating tests:** Lessons 2–8 start with quick recall questions from earlier lessons, and every lesson ends with a strictly graded Mastery Test that swaps in fresh Form B questions on a retake instead of repeating the first test.

## Before vs. After (Frozen Beginner Benchmark)

| Check | Before Rebuild | After Accounting Rebuild |
|---|---|---|
| Finance words used before explanation | 202 violations across 24 steps (0/24 declared terms) | **0 violations** across 34 steps (22/34 declare new terms) |
| Active checks gating "Continue" | 0/24 steps blocked passive Continue | **34/34 steps** enforce active check + reveal tracking |
| Spotting & fixing wrong ideas (6 pretend beginners) | 6 failures (incl. profit = cash, book equity = market value) | **0 failures** across all 6 personas & diagnostic flow |
| Real company filings & verified math | 0 steps | **12 steps** (find, fill in, what-if modes), **0 math errors** |
| Spaced warm-up recall & fresh retakes | 20 failures (no warm-ups; rote fill-in-the-blank tests) | **0 failures** across checked lessons |
| Required real-world transfer concepts taught & checked | 0/19 | **19/19** |
| Selective bolding & pacing | 0/24 turns | **34/34 turns** passed |

Full automated pass (offline mode, `$0` API spend):

- `./scripts/verify.sh` passed all 5 stages: static/framework guardrails, 1,463 core pedagogy/A2UI tests, `ruff`/`mypy`/golden retrieval eval (`20/20` grounded) + **2,928 non-live Python tests** (`92.32%` coverage), web typecheck/lint/**74 Vitest files**/production build, and backend HTTP smoke + **30/30 Playwright end-to-end browser checks**.

## What pretend learners still got wrong & what is not done yet

- **In the offline Accounting simulation, all 6 pretend beginners scored 0 failures** after the rebuild (previously all 6 failed, including learners holding *"profit and cash are the same thing"*, *"negative book equity means bankrupt"*, and *"goodwill means brand loyalty"*).
- **Courses 2–7 are not rebuilt yet:** Statistics, Foundations of Finance, Corporate Finance, Valuation, Investment Philosophies, and The Corporate Life Cycle still run the pre-rebuild lesson structure and will be updated next, one course at a time.

## Honest limits (what I am unsure about)

- **No live AI test run yet (`$0` spent):** Because of the ground rule against spending money on paid AI calls during routine checks, every test above used the deterministic offline tutor. Live language models can still phrase explanations differently, skip bolding, or miss subtle confusion in open-ended chat until tested in a live run (I will ask before running anything paid).
- **Pretend beginners are not real beginners:** Our automated check scans word order and simulates 6 fixed wrong beliefs with rule-based scripts. It proves the structure, gating, math, and fallback paths work — it cannot prove that a real human with zero finance background finds every screen clear and intuitive without trying Lesson 1–8 yourself.
- **Session 1 Mastery Test authorship:** Damodaran's course archive has no post-class quiz handout for Accounting Session 1, so Lesson 1's Form A and Form B Mastery Test questions were authored directly from Session 1 lecture material rather than adapted from an archive handout (Lessons 2–8 map to archive post-class questions).
