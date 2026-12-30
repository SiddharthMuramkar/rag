# Diversified

Diversified is an interactive finance learning environment built on Aswath Damodaran's seven-class curriculum for zero-finance adults aiming to read real businesses and make confident stock-market and diversification decisions.

## Language

**Learner**:
An adult with no prior finance or accounting background using Diversified to build the intuition needed to analyze real businesses and invest confidently.
_Avoid_: User, student

**Class**:
One of the seven core finance subjects from Aswath Damodaran's syllabus: Accounting, Statistics, Foundations of Finance, Corporate Finance, Valuation, Investment Philosophies, and The Corporate Life Cycle.
_Avoid_: Track, course, module

**Lesson**:
One part of a **Class**, in the order Damodaran teaches it. It has three **Steps**, and a **Short Test** at the end. Code and data call it a session.
_Avoid_: Beat, chapter

**Step**:
One idea in a **Lesson**: a short plain-English explanation, one interactive **Widget** with a single thing to try, an optional earned formula card once the idea is clear, and one question with instant feedback. The first starts from everyday life with zero finance acronyms, the second names the idea and its formula, and the third applies it to real companies.
_Avoid_: Rung, beat, ladder, clip

**Goal**:
What a **Learner** can do after a **Step**. It's written in the lesson's file, and the **Tutor** works towards it.

**Tutor**:
The patient AI teacher beside every **Step**. It sees the page, the **Widget**'s current control positions, and any active **Breakdown**, answers in plain English backed by Prof. Damodaran's lecture notes, slides, and exhibits, and can build a focused **Breakdown** widget when asked or when a **Learner** is stuck twice. The words of a **Lesson** are written beforehand, so nobody ever waits for the **Tutor** to begin.
_Avoid_: Chatbot, assistant, agent

**Widget**:
An interactive visual with at most two controls (one is better) inside a **Step** or Tutor **Breakdown**, so the **Learner** sees how one amount changes another before meeting the finance label for it. Replaces the retired v3 learner term "Picture"; internal code and schemas continue to call it a `scene` (`core/domain/scene_cards.py:Scene`, rendered by `SceneView`).
_Avoid_: Picture (in learner copy), visual, dashboard, chart, applet, simulation

**Breakdown**:
A constrained, interactive sub-**Widget** (at most one control, compiled server-side from `LeanBreakdown6` into a standard `Scene` with zero LLM arithmetic) generated on demand by the **Tutor** when a **Learner** taps "Break this down" or gets stuck twice on a **Step**. Lives inside the **Widget** stage switcher beside the **Lesson** **Widget** without cluttering the page.
_Avoid_: Custom chart, AI widget, modal popup, second dashboard

**Saved Widget**:
A self-contained snapshot of a **Lesson** **Widget** or Tutor **Breakdown** saved by a **Learner** to their **Notebook**, storing its immutable visual specification, the **Learner**'s control positions, server-recomputed deterministic outputs, and an optional plain-text note.
_Avoid_: Bookmark, Pin (reserved for Formula Vault), Snapshot, Saved Scene, Artifact

**Formula Vault**:
The section inside **Notebook** where formulas formally introduced in completed **Steps** are gathered automatically for zero-typing active spaced recall ("Remember the formula": Cloze, Faded Parsons assembly, single-flaw Broken-Formula Trap, interleaved discrimination, and paired real-company Transfer micro-widgets).
_Avoid_: Formula Library, Cheat Sheet, Formula Deck, Unlocked Formulas

**Notebook**:
The **Learner**'s personal single-column workspace (`/notebook`) organized into three quiet tabs shown one at a time: **Saved Widgets**, **Formula Vault**, and **Worth Another Look**. Replaces the retired v3 `/progress` page; never a dashboard, score grid, or multi-panel wall.
_Avoid_: Hub, Dashboard, Progress page, Library, Workspace, Portfolio, Analytics

**Short Test**:
Five optional questions at the end of a **Lesson** (at least 60% grounded in audited real-company scenarios across the v4 pilot, with at most three numbers per prompt and zero hand arithmetic). The **Tutor** takes no part in it. Passing counts as finishing the **Lesson**; missing a question never demotes previously earned `solid` mastery.
_Avoid_: Quiz, mastery test, assessment, exam

**Real-World Lab**:
An optional exercise after certain **Lessons** where the **Learner** tries what they learned on a real company's filed figures and makes a decision. No **Lesson** ever waits for one. The website calls it "Practice".
_Avoid_: Capstone, homework, project

**Anchor Company**:
The company a **Learner** looked at last in a **Real-World Lab**. The next one suggests it. The website never uses this name.
_Avoid_: Target stock, case company, ticker

**Decision Brief**:
What a **Learner** decided about one company in a **Real-World Lab**, with what would change their mind. Saving it completes the lab.
_Avoid_: Memo, report, essay, submission

**Concept Map**:
How concepts lead to one another from Accounting through The Corporate Life Cycle, together with the **Learner**'s current mastery, formula recall state, and active misconceptions. The backend uses it inside the unified spaced-recall scheduler to decide what is **Worth Another Look** and which earlier question appears at the end of a **Lesson**. It has no page of its own.
_Avoid_: Skill tree, knowledge graph, syllabus chart

**Worth Another Look**:
The calm active-recall tab inside **Notebook** listing due concepts and formulas (ordered by active misconceptions, overdue formulas, and faded concepts), paired with quiet disclosures for finished goals (**What you can do now**) and **Decision Briefs**. Every due item can be completed inline to clear immediately — with no timer, score, or penalty.
_Avoid_: Refresh queue, flashcards, daily review, streak, decay queue, review backlog

**Zero-YouTube**:
Diversified v4's policy of removing all embedded YouTube video players, clip buttons, `"Also in this lecture"` clip extras, and video timestamps (`~MM:SS`), replacing them with grounded non-video citations (`title`, clean `locator`, and cleanliness-gated `excerpt` inside `SourcesSheet`) from Prof. Damodaran's lectures, slides, and financial statement exhibits.
_Avoid_: Clip, video player, timestamp link
