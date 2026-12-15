# Diversified implementation spec

Build a finance course for adults who have never studied finance. A clinic owner should be able to open a set of accounts, explain why reported profit and bank cash differ, and eventually build and defend a range of values for a business. They should be able to do it again with unfamiliar numbers and explain what would change their mind.

The product uses Aswath Damodaran’s lectures, slides, post-class questions, and valuation workbook. Turn those materials into a guided course that lets learners pause, ask a question in their own words, change a number, and see the consequence. The same fictional clinic connects the lessons. Real filings and unfamiliar cases show whether the idea carries over.

Start with **Cash vs. Profit** in the existing Accounting course. Finish a complete learning loop there, then connect it to the valuation workbench. The full destination is the seven-course journey in §7. The first delivery is a usable section of that journey with its tutor, visuals, tests, and progress working together.

Accounting already has eight lessons, active checks, real filing exercises, and fresh test forms. Use that rebuild as the starting point. [Accounting rebuild report](eval/course_reports/01-accounting.md)

## 1. What the learner does

1. The tutor starts with a decision. “Your clinic made a profit this month. Why did the bank balance fall?”
2. Show an invoice beside the relevant statement lines. Ask the learner to predict what changes when the invoice is paid.
3. The learner picks an answer or changes the payment date. The visual updates immediately. The tutor explains what changed in two or three sentences and names the idea after showing it.
4. The learner can ask a follow-up or tap **I don’t understand**. The tutor helps with the specific part that got in the way and brings them back to the same question.
5. The learner tries another situation with different numbers. A short lesson test checks what they can do independently. The next lesson starts with one brief recall question from an earlier lesson.

Keep the goal, the current question, and the next action visible. Put source details and optional formulas behind a control. On a phone, put the explanation, visual, and action in reading order. Support keyboard controls, numeric entry as an alternative to dragging, reduced motion, and labels that make sense without color. Save the current step and its check status so someone returning after an interruption knows exactly where to resume.

Use plain words first. Say “money customers still owe you” before introducing **accounts receivable**. Use the proper term once it has a concrete meaning, then use it again in the next lesson. Keep the first explanation to one concept and one action. Offer the deeper explanation on request.

## 2. The first complete lesson

Start at [Cash vs. Profit](ragbot/course/catalog.py), lesson `acc-02-cash-vs-profit`, step `acc-02-cash-vs-profit--s1`. Give the learner a fictional clinic with a starting bank balance of **$100,000**. During the month it receives $10,000 from cash sales, earns another $20,000 in work it invoices, pays $12,000 in operating expenses, and buys $15,000 of equipment at month end. This first fixture assumes zero tax, depreciation, debt, and other opening assets.

| What the learner sees | With the invoice unpaid | If the invoice is paid this month |
| --- | ---: | ---: |
| Profit for the month | $18,000 | $18,000 |
| Money customers owe the clinic | $20,000 | $0 |
| Cash from operations | −$2,000 | $18,000 |
| Cash spent on equipment | $15,000 | $15,000 |
| Closing bank cash | $83,000 | $103,000 |

Show only the invoice and two useful outputs at first. Reveal the three statements after the learner makes their prediction. The income statement explains the month’s profit. The balance sheet shows what the clinic owns and owes at month end. The cash flow statement explains how bank cash got from $100,000 to $83,000. With the invoice unpaid, the balance sheet also shows $20,000 owed to the clinic and $15,000 of equipment. Total assets and owner equity both equal $118,000 in this fixture.

Reuse the existing **PredictCheckCard** and statement components. The first control is **When does the customer pay?** The next screen marks the affected rows and explains why the original sale stays the same. Give the learner a short transfer question with a different business and new amounts. Then use the existing lesson test flow. The repeatable fixture above defines expected behavior for the widget, the tutor, and the browser test.

## 3. How the tutor adapts

The lesson supplies the goal, reviewed examples, key terms, common wrong ideas, likely prerequisites, and a short list of useful visuals. The tutor uses the learner’s words, last accepted action, and recent help attempts to choose how to teach. Open questions stay available throughout practice.

| What the learner says or does | What the tutor does next |
| --- | --- |
| “What does receivable mean?” | Explain the word using the current invoice, then point back to the affected row. |
| “I don’t get how you got $83,000.” | Show the opening balance, the two cash outflows, and the cash that actually came in. Let the learner step through it. |
| “Isn’t profit just what I have left in the bank?” | Ask for a prediction about an unpaid bill, reveal the two outcomes, and check the idea on a new invoice. |
| “Why does a higher WACC make the clinic worth less?” | Show the same future cash payment under two discount rates. Explain the change, then return to the clinic valuation. |
| “I still don’t get it.” | Offer a short choice between the word, the numbers, or an earlier idea. If the last approach failed, select a different example or representation. |

A prerequisite detour has a **Back to your question** action that restores the original exercise and inputs. Let the learner choose a setting such as a clinic or a shop. Keep the underlying numbers and the concept consistent across the tutor’s explanation and the visual. When the learner shares an interaction, answer using the change they made and its computed result. Include a reviewed explanation and interaction for each required path so the exercise still works when a model or search request fails.

For Cash vs. Profit, implement two paths first. A learner who asks about the arithmetic gets the bank-balance calculation one line at a time. A learner who thinks payment creates a second sale gets a short detour on when the work is earned, followed by the original payment exercise with their previous inputs.

### Practice, mastery, and recall

- **Practice.** Ask for a prediction, classification, or number before the reveal. An attempt lets the learner continue, with feedback. **Show me** lets them continue and queues the concept for review. Opening a visual alone supplies no evidence of understanding.
- **Mastery.** Use a short server-graded test with an unfamiliar scenario covering the lesson outcomes. Keep the existing 75% pass threshold. Use deterministic scoring for numeric answers and structured reasoning choices, including stated units and tolerances. Test help pauses the attempt for practice, then returns with a fresh equivalent question. The answer key stays on the server.
- **Review.** A missed question links to the exact concept and a new practice example. A retake uses a fresh form and new numbers. Begin later lessons with a short recall question from due concepts. Persist check, review, and assessment outcomes through progress and History. Keep the tutor conversation in the active session.
- **Navigation.** Keep a recommended beginner sequence and the existing jump-ahead option. Browsing a later lesson and mastering an earlier one remain distinct in progress.

## 4. How the app works

Here is the path when someone asks why the clinic has less money in the bank.

```mermaid
flowchart LR
    A["Learner asks or changes a value"] --> B["Course service loads step and progress"]
    B --> C["Retriever finds course evidence"]
    C --> D["Pydantic AI runs tutor on the selected model"]
    D --> E["App checks reply and resolves approved visual"]
    E --> F["Text, sources and A2UI go to the browser"]
    F --> G["React draws visual and calculates changes"]
    G -->|"Learner shares result or submits an answer"| B
```

| Part | What it does in this repo | Where to start |
| --- | --- | --- |
| Lesson | Sets what the learner should be able to do, which exercise to try, and how progress counts. The course service connects everything for one turn. | [Catalog](ragbot/course/catalog.py) · [Course service](ragbot/course/service.py) · [Progress rules](ragbot/course/state.py) |
| RAG | Looks up relevant passages in the course before the tutor answers. The system stores short pieces of slides and transcripts with source metadata. A lookup scopes them to the course, ranks them, and passes a few passages to the tutor with their IDs. | [Retriever interface](ragbot/retrieval/base.py) · [Local search](ragbot/retrieval/local.py) · [Pinecone search](ragbot/retrieval/pinecone.py) |
| Pydantic | Checks the shape of inputs and outputs. For example, a tutor reply has text and a list of citation indices. App checks verify those indices, and source review and arithmetic tests establish correctness. | [AI output schemas](ragbot/ai/schemas.py) |
| Pydantic AI | Runs the tutor. It adds instructions and lesson context, calls the chosen model, runs allowed tools, streams replies, and can ask the model to retry invalid output. The server supplies the context on each run. | [Tutor and runners](ragbot/ai/agents.py) · [Turn context](ragbot/ai/deps.py) · [Validation and teaching hooks](ragbot/ai/capabilities.py) |
| Model provider | Sends the model request and returns generated text or structured output. The provider adapter sets the server URL, authentication, model, and settings. | [Provider adapter](ragbot/ai/provider.py) · [Settings](ragbot/config.py) |
| A2UI | Delivers a description of an approved visual. React looks up the component name in the catalog and draws it with the supplied values. | [Surface builder](ragbot/a2ui_composer.py) · [Browser catalog and renderer](web/src/lib/a2ui/catalog.tsx) · [Lesson stream and actions](web/src/lib/course/useCourseSession.ts) |

**The two credentials follow different paths.** `PINECONE_API_KEY` goes to the backend’s Pinecone client. It opens the configured index and searches the course namespace. The retrieved passages flow into the tutor’s context. A separate server credential authenticates the model request. The checked-in provider adapter supports LithosAI and Vercel AI Gateway. With `RAGBOT_PROVIDER=auto`, a configured Gateway credential takes precedence. Set the provider explicitly for a comparison and use `RAGBOT_TUTOR_MODEL` to pin the tutor model. In `RAGBOT_OFFLINE=1`, the app uses local search and deterministic models with zero provider calls. [Pinecone authentication](https://sdk.pinecone.io/python/getting-started/authentication.html)

For “Why did bank cash fall?”, the lesson gives search a head start with terms such as “credit sale” and “accounts receivable.” Pinecone search combines matches by wording and by meaning, then scores the best passages again. A passage is often called a chunk. An embedding is the list of numbers used for the meaning match. If the tutor explains the wrong topic, check the returned passages before changing the prompt.

**One request, from click to screen.** The browser opens the lesson-turn stream through the web proxy. `CourseOrchestrator.prepare_turn` loads the selected step and checks the action. The service retrieves excerpts and calls the tutor with the current question and context. `stream_tutor_turn` yields incremental text. The stream then carries the validated answer, lesson state, sources, and visual messages. The browser processes the visual messages and renders the matching React component. **Share with tutor** sends the typed interaction through the existing action route, which creates a new lesson turn with the step and input change. [Lesson routes](ragbot/server.py) · [Visual action sender](web/src/components/studio/WidgetInteractionBar.tsx)

Keep the existing search and model boundaries. When quality is poor, replay the same question with the same excerpts to compare models. To compare retrieval, hold the tutor model and instructions fixed and record which source passages each retriever found. Change providers or search infrastructure only when that comparison gives a concrete reason. Start with a known question, a relevant source excerpt, and an expected learner action.

## 5. How visuals and numbers work

**The existing app** can ask a separate model to compose a widget surface, validate the result, and fall back to a built-in visual. **The new guided path** gives the tutor a smaller choice. The lesson defines the approved visual and data for each teaching approach. The tutor may select an allowed approach and explain why. The application resolves that choice to a typed widget with reviewed inputs. Keep the existing A2UI renderer and use the same resolver as the remaining lessons move to the new path. Keep Open Q&A and existing lessons usable during rollout.

For guided tutoring, use the existing structured reply to carry the optional choice of approved approach. Build on the current adaptive visual directive. The step supplies the allowed choices and their fixtures. The service maps the validated choice to the visual and sends it through the current A2UI event. A reply with no choice gets the step’s default. Going backward or opening a new example changes the active exercise through the course service.

For the clinic invoice, the backend sends a surface with a known component name and fields such as the invoice amount, when payment happens, currency, and period. In this repo, `createSurface` opens that surface and `updateComponents` supplies the components, including a root. The browser’s message processor and catalog mount the existing React implementation. To change the layout, edit that component. To change the example, edit the lesson’s fixture. [A2UI message reference](https://a2ui.org/reference/messages/)

Rules for a guided visual:

- Start with one question, one meaningful input, and visible outputs. Each labeled row or number has a purpose in the exercise. Show before and after values together when comparison is the point.
- Validate the widget kind, data, and action at the transport boundary. Resolve the visual against the active lesson step. Invalid or stale choices fall back to the current step’s reviewed visual. The app supplies all executable components, grading rules, and finance formulas.
- Keep signed money amounts, currency, period, percent units, rounding rules, and edge cases explicit. Use the existing [Python finance engine](ragbot/finance/math_engine.py) for authoritative calculations and [browser calculations](web/src/lib/finance/calculators.ts) for instant preview. Where both compute the same result, run shared fixtures through both. On a checked interaction, the server recomputes from accepted inputs before grading or letting the tutor use the result.
- Bind interaction events to the learner’s current exercise and turn. A late response or duplicate submit must leave the newer visual and recorded result intact. Keep provisional text separate from the final answer and assess progress through course rules.
- For each step, give evidence a real destination, such as a lecture timestamp, slide page, or dated filing line. Label the clinic numbers as fictional and keep source facts, example assumptions, and calculated results identifiable. If evidence is missing, say which claim could not be verified and offer the reviewed lesson example when available.

## 6. The valuation workbench

The capstone starts with the fictional clinic a few years later. It ends with a learner who can repeat the same process for their own business using annual totals. The first model covers an operating business with cash flows and discount rates in one currency and cash arriving at year end. Keep assumptions editable, show their units and where they came from, and let the learner export a one-page summary of the inputs, range, and main sensitivity.

| Screen | What the learner does |
| --- | --- |
| Read the business | Enter or bring forward annual revenue, operating expenses, taxes, equipment spending, and money tied up in operations. Explain why the cash figure differs from profit. Identify one unusual item and decide how to handle it in the forecast. |
| Forecast the cash | Set growth, operating margins, and reinvestment assumptions. Follow one year from operating profit, also called earnings before interest and taxes (EBIT), to the cash available to all funders, called **free cash flow to the firm (FCFF)**. Use `EBIT × (1 − tax rate) + depreciation and amortization − capital spending − increase in non-cash working capital`. Show earnings before interest, taxes, depreciation, and amortization (EBITDA) on the profit side of the bridge. |
| Decide how risky it is | Start with the rate for a benchmark treated as free of default risk in the chosen currency. Show how equity investors ask for more to bear risk and how lenders price borrowing. Introduce bonds, credit ratings including AAA, default spreads, the equity risk premium, and its country-risk component with dated examples. Use market-value estimates or a clearly labeled target financing mix for a private business. Compute **weighted average cost of capital (WACC)** from equity cost and after-tax borrowing cost. |
| Value the clinic | Bring forecast cash and the value of cash flows beyond the forecast into today’s money. Show operating business value, then add excess cash and subtract debt to get equity value for this case. Show low, base, and high scenarios. Ask the learner to change one assumption and explain the direction and size of the change. |

**Acceptance fixture.** Across three years, operating profit is $160k, $168k, and $176k. Depreciation and amortization are $12k, $13k, and $14k. Equipment spending is $32k, $33k, and $34k. Taxes are 25% and the increase in non-cash working capital is $10k each year. FCFF comes to $90k, $96k, and $102k.

The base case uses 60% equity at 12% and 40% debt at 6% before tax. Show the two contributions before combining them in `0.60 × 12% + 0.40 × 6% × (1 − 0.25) = 9%`. With 3% stable annual growth and end-of-year timing, operating value is **$1,594.23k**. At 10%, keeping cash flows and growth fixed, it is **$1,365.41k**. At 8% it is **$1,914.61k**. Base equity value is **$1,454.23k** with $60k excess cash and $200k debt. In the base case, 84.81% of operating value comes from cash beyond the forecast. Show that share and ask what it makes the learner want to check. If WACC is at or below stable growth, explain which input needs attention and leave the affected values blank until corrected. [Damodaran’s DCF valuation notes](https://pages.stern.nyu.edu/adamodar/pdfiles/eqnotes/dcfval.pdf)

**Excel bridge.** Teach the same sequence in the browser first. Then add **Find this in Damodaran’s workbook** beside each relevant input and output. Start with `fcffsimpleginzu.xlsx`. The inspected copy has SHA-256 `d6ffb67d965dc22463e4d013636befab3da431e7fc608936a82612fa73198e72`. Examples include the labels for revenue and risk-free rate in **Input sheet** rows 11 and 34, and FCFF, cost of capital, terminal value, and equity value in **Valuation output** rows 9, 12, 18, and 29. Link learners to the original file. Before shipping, pin the referenced version, verify the complete mapping and units, and reconcile one workbook case with matching timing and assumptions. Explain differences in forecast years, reinvestment, or discount rates wherever the browser example simplifies them. [Damodaran’s spreadsheet library](https://pages.stern.nyu.edu/adamodar/New_Home_Page/spreadsh.htm)

Let learners work with their own aggregate inputs in the browser after the sample case. Keep those figures on their device by default. Share only the selected inputs and outputs when they explicitly ask the tutor for help. Label the result an educational estimate and keep the assumptions visible beside the range.

## 7. The seven-course journey

Keep the existing course order and durable IDs. Use the clinic to carry assumptions forward. Alternate with public companies and different business types so learners practice spotting when a method fits.

| Course | What the learner can do at the end |
| --- | --- |
| Accounting | Read the three statements, trace an invoice through them, and explain profit, cash, debt, and equipment spending from a real filing. |
| Statistics | Read variation and uncertainty in appointment demand or business outcomes, and explain what a small sample can support. |
| Foundations of Finance | Compare money today and later, explain what a bond pays, and describe why risk changes the return people require. |
| Corporate Finance | Decide whether an equipment purchase creates value, estimate the cost of equity and debt, and defend a WACC assumption. |
| Valuation | Value a business from its cash flows, explain the gap between business and owner value, and use price-to-earnings (P/E) to compare the price paid for each dollar of earnings in comparable profitable businesses. |
| Investment Philosophies | Explain why investment approaches disagree, compare their assumptions, and identify what evidence would change a conclusion. |
| The Corporate Life Cycle | Adapt growth, risk, and financing assumptions for a young, mature, or declining business and explain how those changes affect value. |

The learner who takes a break can review one earlier idea and carry on. The learner who understands quickly can work through the same outcomes with fewer explanations. Each course ships with reviewed source links, practical checks, fresh test forms, and a task using an unfamiliar case.

## 8. How to change it yourself

Start both processes using the existing offline instructions in the [README](README.md). Open the first Accounting lesson and then the Cash vs. Profit exercise. Use the existing **Unlock All** option if you want to go directly there.

| I want to change… | Change this first | Check this afterward |
| --- | --- | --- |
| The example, order, or skill the lesson teaches | Edit the example in [reviewed practice cases](ragbot/course/guided_cases.py). Edit the order and lesson goal in the [course catalog](ragbot/course/catalog.py). Both use the same step ID, such as `acc-02-cash-vs-profit--s1`. | Reopen the step. Its prompt, visual, and check should still ask the same question. Run the existing curriculum contract test when mirrored fields change. |
| What the tutor says when the learner is stuck | [Accounting teaching rules](ragbot/ai/accounting_teaching.py) for the reviewed example, [AI instructions](ragbot/ai/agents.py) and [adaptive hooks](ragbot/ai/capabilities.py) for general behavior. | Ask the same question twice and replay a wrong prediction. Confirm the next explanation changes approach and keeps the same goal. |
| Which passage the tutor reads | Start with the step’s retrieval query and preferred sources. Inspect the [retrieval logic](ragbot/course/service.py) next. | Check the returned chunk IDs and open a citation. Add a retrieval case if the right passage was missing. |
| Which visual appears or how it looks | Change the step’s approved visual choice or edit the component registered in the [browser catalog](web/src/lib/a2ui/catalog.tsx). | Play the exercise with a keyboard and with a mouse. Confirm the action returns the value that appeared on screen. |
| How a number is calculated | Change the relevant pure function in the [Python engine](ragbot/finance/math_engine.py) and [browser calculator](web/src/lib/finance/calculators.ts), where applicable. | Compare both against one hand-calculated example and an edge case. |
| Which model answers | Change the tutor role settings in [config](ragbot/config.py) through the existing environment variables. | Replay the same excerpts and cases. Compare whether the learner gets a clear next action and correct feedback, alongside cost and response time. |

Deliver a local replay for one synthetic lesson turn using the actual browser path or a small script against the existing stream. It should show the step ID, action, retrieval query and source IDs, selected provider and model name, validated answer, visual kind and props, and any fallback reason. Let the maintainer change one teaching example and one visual input and see each change on the next replay. Use synthetic inputs in replay output and keep credentials and learner financial data out of traces.

## 9. What counts as working

| Check | Done when |
| --- | --- |
| Complete browser journey | A learner predicts, changes the payment date, gets feedback, asks for help twice, returns from a detour, tries a fresh case, takes the test, and resumes from saved progress. Verify the journey on desktop and phone widths. |
| Learning quality | Before wider rollout, try the Accounting and capstone flows with at least five people who have no formal finance training. Give an unfamiliar exercise before and a matched exercise afterward. Aim for at least four of five to explain profit versus cash and use an unfamiliar example to produce a valuation range, explain the effect of higher WACC, and identify one assumption worth checking. Learners can use the workbench independently during the valuation task. Check one concept again the following week. |
| Sources and math | Every required pilot concept has a clear source and a reviewed exercise. Tests cover the invoice, statement reconciliation, WACC, terminal-growth boundary, operating-to-equity bridge, and an aligned workbook fixture. The automated Accounting benchmark remains a regression check. |
| Reliability | Test missing evidence, provider timeout, invalid widget, disconnect and retry, stale events, and two learners with separate progress and History. A failed model call can still leave a usable reviewed exercise. Assessments remain server-graded and duplicate submissions keep one attempt. |
| Speed | Browser math updates within 100 ms at the 95th percentile on the pilot test device. Initial staging targets are a meaningful explanation or usable exercise within 5 seconds and the required visual within 8 seconds at the 95th percentile, measured on at least 30 turns and reported by case and provider. Count from submit. Loading labels supply no learning feedback. |
| Maintainability | A maintainer can follow a replay, edit the clinic example, choose an approved visual, and identify whether an incorrect answer came from the source, prompt, or calculation. There is one normal path through the pilot lesson. |

## §10. Implementation and release

This is the next product spec for the `rag` checkout inspected at `3288ed6`. The completed v2 milestone plan referenced by `CLAUDE.md` and `PROGRESS.md` is available with `git show 3288ed6:SPEC.md`. Use the delivery order below for this product work.

1. **Complete Cash vs. Profit.** Wire the clinic fixture, expected statements, two adaptation paths, a fresh transfer case, and lesson assessment through the real studio. Add the local replay with this slice. Reuse the Accounting rebuild’s check, review, and state mechanisms. Acceptance is the working lesson and its complete offline browser journey.
2. **Connect the clinic to valuation.** Ship the workbench with a short prerequisite path from annual statements through cash flow, WACC, and a range of values. Include the WACC help path in §3, the workbook bridge, and own-business mode. Use the pilot to correct the experience before expanding the course.
3. **Carry the same experience through all seven courses.** Keep the new teaching and visual resolution path for migrated steps. Use existing content as the starting material, author fresh transfer tests, and close source and prerequisite gaps. Remove superseded teaching paths after their callers move. Update [How It Works](web/src/app/how-it-works/page.tsx) to show the finished experience in one example. Suggested lead: “Can your clinic make a profit and still run short of cash? Try it with a tutor.”
4. **Verify release against §9.** Keep WorkOS identity, existing learner progress and test history, current live provider wiring and deployment configuration. Use the repo’s locked `./scripts/verify.sh` for offline verification. Use the existing authorized PR and deployment process. Live staging evaluation requires a separately authorized run with a recorded budget. Report the signed-in journey, real model and retrieval behavior, latency, and learner pilot results before making launch claims.
