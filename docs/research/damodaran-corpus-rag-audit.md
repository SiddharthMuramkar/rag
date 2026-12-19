# Damodaran 7-Class Website, Local Corpus, and Beginner RAG Audit

- **Issue**: `SiddharthMuramkar/rag#69` (research input to map `#66`, blocking `#74` and `#75`)
- **Audit date**: 2026-12-19 (base commit `1f40df4`)
- **Primary sources inspected**:
  - Live Damodaran website (`https://pages.stern.nyu.edu/~adamodar/` -> `New_Home_Page/home.htm`, `onlineclass.htm`, `teaching.html`, and all 7 live `webcast*.htm` class pages + legacy `webcastinvphil.htm`)
  - Local curriculum & corpus metadata (`content/curriculum/tracks.json`, `content/curriculum/corpus_sources.json`, `content/sessions/track_*.json`, `content/concept_tags.json`, `content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`)
  - Raw/prepared corpus artifacts (`prepare_corpus.py`, `prepared/REPORT.md`, `prepared/manifest.jsonl`, `prepared/chunks.jsonl`, `prepared/text/`, `prepared/transcripts/REPORT.md`, `transcripts/INDEX.csv`, `transcripts/`, gitignored `assets/` & `data/pipeline/pipeline_report.json`)
  - Retrieval, Tutor prefetch, and Mastery Test code (`retrieval/service.py`, `retrieval/query_rewrite.py`, `retrieval/pipeline/{sources,segment,enrich,tagger}.py`, `retrieval/adapters/pinecone_store.py`, `retrieval/ARCHITECTURE.md`, `api/app.py`, `agent/{prefetch,tutor,history}.py`, `core/domain/retrieval.py`, `eval/retrieval_eval.json`, `eval/beginner_benchmark/`, `content/items/track_{1..6}_items.json`, `assessment/sampler.py`, `assessment/ARCHITECTURE.md`)

---

## 1. Executive Summary

1. **Core syllabus structure matches 1:1 across all 7 Classes (163 core Lessons)**, but significant primary material is missing, corrupted, or unindexed:
   - **28 practical webcasts** (15 Corporate Finance *In-Practice* + 13 Valuation *Tools*), **27 unique Excel workbooks**, **10 `.ppt` decks**, **27 CF/Val PDFs already converted in `prepared/text/`**, and **198 transcripts** sit outside the indexed corpus.
   - **4 core Lesson transcripts are broken**: 2 missing (`session.3_03_cash_flows`, `session.4_16_investment_returns_loose_ends`) and **2 silently duplicated from typos on Damodaran's own live HTML pages** (`session.6_05_valuation_basics` contains Lesson 4's transcript; `session.7_12_valuing_mature_firms` contains Lesson 11's transcript).
   - **Class 7 (The Corporate Life Cycle) has zero post-class tests on Damodaran's site**, leaving all 21 Lessons without Mastery Tests (`content/items/` stops at `track_6_items.json`).
2. **`prepared/REPORT.md`'s "53 Accounting chunks vs. 2,603 Corporate Finance chunks" gap is an artifact of four compounding causes — and transcripts only partially compensate**:
   - **68.6%** of `prepared/chunks.jsonl` is 16 giant SEC 10-K/10-Q filings inside Corporate Finance (`78.9%`) and Valuation (`84.2%`), none of which are indexed by `retrieval/pipeline/`.
   - `prepare_corpus.py` (`L25, L64-65`) strips **2,818 slide images** with zero OCR/VLM extraction — wiping out **45.8% (65/142)** of Accounting slide pages (and **81.8%–86.7%** of pages in Illustration decks `2A`/`3A`/`4A`, leaving empty headings and callout digits instead of Coca-Cola/Netflix/Peloton tables).
   - `prepared/REPORT.md` omits transcripts entirely and does **not** describe the active index: running `retrieval/pipeline/` yields **4,149 chunks** across **76 concepts** (Accounting jumps to **238 chunks**, with **74.5%** of characters coming from transcripts).
   - However, **83.3% (10/12)** of Accounting transcripts (and **100%** of Class 7) are **unpunctuated YouTube auto-captions** containing ASR distortions (e.g., `"current librarie"` for `"current liabilities"`) and no tabular numbers.
3. **Beginner RAG looks healthy on the internal eval (`92.50%` beginner recall) only because the eval overfits production blind spots**:
   - `eval/retrieval_eval.json` passes oracle `concepts` on **40/40** beginner cases, `session_ids` on **0/40** (inverted from runtime!), and **35/40 (87.5%)** directly hit the 40 hardcoded regexes in `retrieval/query_rewrite.py`.
   - On **12 unseen plain-English beginner queries** run against the offline index under realistic runtime filters: only **3/12 (25%)** triggered any rewrite rule; **2/12 returned 0 hits** (including deferred revenue in Lesson 2 and stock-based compensation in Lesson 5); default `session_ids` scoping **hid 100% of verified company statement `sheet` chunks** (`session_id=None`), returning a 180-char empty slide stub for Coca-Cola instead of audited numbers; `max_difficulty=2` leaked MBA Corporate Finance EVA lectures into beginner queries; and `agent/prefetch.py:162` truncates every prefetched chunk to **360 chars**, discarding **~73%** of every 1,350-char transcript chunk.
4. **Stale local artifacts & docs to watch out for**:
   - Gitignored `data/pipeline/pipeline_report.json` in the primary checkout (`/Users/siddharth/Desktop/rag/data/pipeline/pipeline_report.json`) is stale from a pre-refactor schema (`1,212` chunks, `64` concepts, old IDs `track.6_relative_valuation` / `track.7_synthesis`, `session_id=None`, and leaked `post` chunks).
   - `retrieval/ARCHITECTURE.md` still reports `3,848` chunks and `28` eval cases (actual current pipeline: **4,149 chunks** and **68 eval cases**); `assessment/ARCHITECTURE.md` reports `681` items (actual: **683 items**).

---

## 2. Live 7-Class Website Syllabus vs. Local Corpus Mapping

Damodaran's homepage (`https://pages.stern.nyu.edu/~adamodar/` -> `New_Home_Page/home.htm`) links to his online classes directory (`https://pages.stern.nyu.edu/~adamodar/New_Home_Page/onlineclass.htm`), which lists the exact seven Classes mapped in `content/curriculum/tracks.json`.

### 2.1 Seven-Class Parity Matrix (Live Site vs. Repo)

| # | Class & Live Page | Live Core Lessons | Local `content/sessions/` | Live Core Slide PDFs | Live Post-Class Tests / Solns | Indexed Chunks (`retrieval/pipeline/`) | Live Unmapped Material & Data Defects |
|---|---|---|---|---|---|---|---|
| **1** | **Accounting** ([`webcastacctg.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastacctg.htm)) | **12** (Preview + 1, 2, 2A, 3, 3A, 4, 4A, 5, 5A, 6, 6A) | **12** (`track_1_accounting.json`) | 11 (Preview has none) | 10 tests + 10 solns (Preview & 1 have none) | **238** (151 lecture, 78 slide, 9 sheet) | **76 slide images stripped** (55 in `2A`–`6A` Illustrations); 10/12 transcripts unpunctuated auto-captions. |
| **2** | **Statistics** ([`webcaststatistics.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcaststatistics.htm)) | **14** (Preview + 1, 2, 2A, 3, 3A, 4, 4A, 5, 5A, 5B, 6, 6A, 6B) | **14** (`track_2_statistics.json`) | 14 (incl. `Stat101Preview.pdf`) | 13 tests + 13 solns (Preview has none) | **369** (235 lecture, 134 slide) | 5 Statistical Tools notes, 4 books, ~25 external articles unmapped; 10/14 transcripts unpunctuated. |
| **3** | **Foundations of Finance** ([`webcastfoundationsonline.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastfoundationsonline.htm)) | **12** (Sessions 1–12; `onlineclass.htm` blurb erroneously says "nine sessions") | **12** (`track_3_foundations.json`) | 12 | 11 tests + 11 solns (S1 has none) | **265** (132 lecture, 119 slide, 14 sheet) | **Missing transcript**: Lesson 3 Cash Flows (`y_T3kubRm7Q`, `TranscriptsDisabled`) has **0 lecture chunks** (6 slide chunks only). 8/11 transcripts unpunctuated. |
| **4** | **Corporate Finance Online** ([`webcastcfonline.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastcfonline.htm)) | **37** (Intro + Sessions 1–36) | **37** (`track_4_corporate_finance.json`) | 36 (Intro has none) | 35 combined test+soln PDFs (Intro & S36 have none) | **940** (480 lecture, 460 slide) | **15 *In-Practice* webcasts** (15 MP4s, 8 `.ppt`, 14 `.xls`, 11 SEC filings, 6 analytical PDFs) unindexed. **Missing transcript**: Lesson 16 (`NoTranscriptFound`). |
| **5** | **Valuation Online** ([`webcastvalonline.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastvalonline.htm)) | **25** (Sessions 1–25; live slide PDF numbering shifts at S20 -> `session19A.pdf`, S21–25 -> `session20.pdf`–`24.pdf`, accurately mapped in `corpus_sources.json`) | **25** (`track_5_valuation.json`) | 25 | 25 combined test+soln PDFs (`valonlinetests/`) | **564** (289 lecture, 275 slide) | **13 *Valuation Tools* webcasts** (13 MP4s, 2 `.ppt`, 16 `.xls`/`.xlsx`, 5 SEC filings, 5 analytical PDFs, 1 blog post) unindexed (10+ Tools transcripts exist in `transcripts/11_*` & `12_*`). 20/25 transcripts unpunctuated. |
| **6** | **Investment Philosophies Online (2025)** ([`webcastinvphil2025.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastinvphil2025.htm)) | **42** (Sessions 1–42; supersedes older 38-Lesson [`webcastinvphil.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastinvphil.htm) by splitting Risk into S2–4 and adding S38–41 Alternatives/Collectibles/Crypto) | **42** (`track_6_investment_philosophies.json`) | 42 (`invphilslides25/`; 33 hidden empty `<a>` links to legacy `invphilslides19/` properly ignored) | 42 tests + 42 solns (`postclass/`) | **1,073** (601 lecture, 472 slide) | **Corrupted duplicate transcript (live-site typo)**: live S5 (*Valuation: The Basics*) links to S4's YouTube video (`nc6EKMUFPcc`), so `05_valuation-the-basics.md` is byte-identical to S4 (*Understanding Risk III*). **1,114 slide images stripped**. |
| **7** | **The Corporate Life Cycle** ([`webcastCLC.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastCLC.htm)) | **21** (Class Overview `CLCclassintro.pdf` + Chapters 1–20 `Ch1.pdf`–`Ch20.pdf`) | **21** (`track_7_corporate_life_cycle.json`) | 21 | **0** (none published on Damodaran's site) | **700** (453 lecture, 247 slide) | **Corrupted duplicate transcript (live-site typo)**: live S12 (*Valuing and Pricing Mature Firms*) links to S11's YouTube video (`rioTguFIH3U`), so `12_valuing-and-pricing-mature-firms.md` is byte-identical to S11 (*Valuing Growth Firms*). **0 Mastery Test items**; **692 slide images stripped**; **21/21** transcripts unpunctuated. |
| **Total** | | **163 core** (+28 In-Practice/Tools) | **163** | **161 core** | **136 testable Lessons** | **4,149 chunks** (76 concepts) | **27 unique `.xls`/`.xlsx`** (3 overlap CF & Val: `ERPFeb13.xls`, `walmartreturncalculator.xls`, `SP500eps.xls`), **10 `.ppt`**, **28 MP4s**, **2,818 stripped slide images**. |

> **Curriculum alignment note**: `content/curriculum/tracks.json` maps the exact 7 Classes (`track.1_accounting` through `track.7_corporate_life_cycle`), and `content/curriculum/corpus_sources.json` maps all 163 core Lessons cleanly (`324` source records = `161` slide docs + `161` transcript docs + `2` dataset JSONs, minus the 2 missing transcripts and 2 slide-less intro Lessons). Every Lesson in `content/sessions/track_*.json` currently ships a fixed 3-step structure (`_01_framing`, `_02_mechanics`, `_03_synthesis`).

### 2.2 Class 1 (Accounting) — Complete 12-Lesson Live vs. Local Audit

Live source: [`https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastacctg.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastacctg.htm) (YouTube playlist `PLUkh9m2BorqmKaLrNBjKtFDhpdFdi8f7C`). Local sources: `content/sessions/track_1_accounting.json`, `content/curriculum/corpus_sources.json`, `prepared/text/01-Accounting-101/slides/`, `transcripts/02_accounting/`.

| Live # | Live Title & Video | Live Slides & Test/Soln PDFs (`pdfiles/Accounting101/...`) | Local Lesson ID (`track_1_accounting.json`) | Slide Pages (`<100` chars) | Stripped Images | Transcript Style | Indexed Chunks (Slide / Lec) |
|---|---|---|---|---|---|---|---|
| **Preview** | Introduction to sessions ([`Jbp3-AU9v_g`](https://youtu.be/Jbp3-AU9v_g)) | No slides; no test | `session.1_00_preview` (`has_test=false`) | — | — | Unpunctuated (2m06s, 1,905 ch) | **2** (0 / 2) |
| **1** | Financial Statements: An Overview ([`7rW7lpQZpqY`](https://youtu.be/7rW7lpQZpqY)) | [`slides/session1.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session1.pdf); no test | `session.1_01_financial_statements_overview` (`has_test=false`) | 11 (5) | 5 | Unpunctuated | **16** (6 / 10) |
| **2** | Income Statements: Measuring Profits ([`Q8wKr1QDSwg`](https://youtu.be/Q8wKr1QDSwg)) | [`slides/session2.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session2.pdf); [`session2test.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session2test.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session2soln.pdf) | `session.1_02_income_statements` (`has_test=true`) | 13 (2) | 2 | Punctuated | **24** (11 / 13) |
| **2A** | Income Statements: Illustrations ([`UYxJl2GvdGw`](https://youtu.be/UYxJl2GvdGw)) | [`slides/session2A.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session2A.pdf); [`session2Atest.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session2Atest.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session2Asoln.pdf) | `session.1_02a_income_statements_illustrations` (`has_test=true`) | 13 (**9**) | **15** | Punctuated | **19** (**4** / 15) |
| **3** | Balance Sheets: Asset Base and Debt Due ([`cSuc2HHQpxc`](https://youtu.be/cSuc2HHQpxc)) | [`slides/session3.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session3.pdf); [`session3test.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session3test.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session3soln.pdf) | `session.1_03_balance_sheets` (`has_test=true`) | 13 (2) | 2 | Unpunctuated | **23** (11 / 12) |
| **3A** | Balance Sheets: Illustrations ([`Gr4JwDB1iRM`](https://youtu.be/Gr4JwDB1iRM)) | [`slides/session3A.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session3A.pdf); [`session3Atest.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session3Atest.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session3Asoln.pdf) | `session.1_03a_balance_sheets_illustrations` (`has_test=true`) | 15 (**13**) | **15** | Unpunctuated | **16** (**2** / 14) |
| **4** | Cashflow Statements: Cash In and Out ([`XobT12fvkXc`](https://youtu.be/XobT12fvkXc)) | [`slides/session4.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session4.pdf); [`session4test.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session4test.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session4soln.pdf) | `session.1_04_cashflow_statements` (`has_test=true`) | 11 (6) | 6 | Unpunctuated | **16** (5 / 11) |
| **4A** | Cash Flow Statements: Illustrations ([`U954oEU7_0w`](https://youtu.be/U954oEU7_0w)) | [`slides/session4A.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session4A.pdf); [`session4Atest.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session4Atest.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session4Asoln.pdf) | `session.1_04a_cashflow_statements_illustrations` (`has_test=true`) | 11 (**9**) | **9** | Unpunctuated | **16** (**3** / 13) |
| **5** | Accounting Inconsistencies & Consequences ([`un6-H_wOizM`](https://youtu.be/un6-H_wOizM)) | [`slides/session5.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session5.pdf); [`session5test.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session5test.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session5soln.pdf) | `session.1_05_accounting_inconsistencies` (`has_test=true`) | 15 (1) | 1 | Unpunctuated | **27** (14 / 13) |
| **5A** | Accounting Inconsistencies: Illustrations ([`o4_GwR_6jR4`](https://youtu.be/o4_GwR_6jR4)) | [`slides/session5A.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session5A.pdf); [`session5Atest.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session5Atest.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session5Asoln.pdf) | `session.1_05a_accounting_inconsistencies_illustrations` (`has_test=true`) | 12 (6) | **9** | Unpunctuated | **25** (6 / 19) |
| **6** | Financial Ratios: Of comps and peer groups ([`ZXXF-rSaE9E`](https://youtu.be/ZXXF-rSaE9E)) | [`slides/session6.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session6.pdf); [`session6test.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session6test.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session6soln.pdf) | `session.1_06_financial_ratios` (`has_test=true`) | 15 (5) | 5 | Unpunctuated | **25** (10 / 15) |
| **6A** | Financial Ratios: Illustrations ([`pL2wIDWXN68`](https://youtu.be/pL2wIDWXN68)) | [`slides/session6A.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/slides/session6A.pdf); [`session6Atest.pdf`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session6Atest.pdf) & [`soln`](https://www.stern.nyu.edu/~adamodar/pdfiles/Accounting101/postclass/session6Asoln.pdf) | `session.1_06a_financial_ratios_illustrations` (`has_test=true`) | 13 (7) | **7** | Unpunctuated | **20** (6 / 14) |
| *Dataset* | Curated audited statements (`KO`, `NFLX`, `PTON`) | — | `content/datasets/real_statements.json` (`session_id=null`) | — | — | Structured JSON | **9** (`sheet`) |
| **Class 1 Total** | **12 live Lessons** | **11 slides, 10 tests, 10 solns** | **12 Lessons + 9 sheet chunks** | **142 (65)** | **76** | **10/12 unpunctuated** | **238** (78 / 151 / 9) |

---

## 3. Root-Cause Analysis: Why `prepared/REPORT.md` Shows Thin Early-Class Coverage

`prepared/REPORT.md` reports only **53 chunks** for `01-Accounting-101` (and 139 for Statistics, 106 for Foundations) versus **2,603 chunks** for `04-Corporate-Finance-Online` and **1,225** for `05-Valuation-Online`. Four distinct causes create this distortion — and together they expose a real content-quality hole in the early Classes.

### Cause 1: 16 Giant SEC Filings Bloat Corporate Finance & Valuation (`68.6%` of `prepared/chunks.jsonl`)
Inspecting `prepared/manifest.jsonl` and `prepared/chunks.jsonl` shows that `prepare_corpus.py` ingested 16 full annual/quarterly filings (`annual-report` category) linked from Corporate Finance's *In-Practice* and Valuation's *Tools* tables:
- `04-Corporate-Finance-Online` (`2,603` chunks): **2,054 `annual-report` chunks (78.9%, 1,200 pages, 4.15M chars across 11 filings)** + 444 slides + 105 tests.
- `05-Valuation-Online` (`1,225` chunks): **1,031 `annual-report` chunks (84.2%, 684 pages, 2.09M chars across 5 filings)** + 120 slides + 74 post-class tests.
- `01-Accounting-101` (`53` chunks): **28 slide chunks** (142 pages, 57,944 chars) + 12 test chunks + 13 solution chunks. Because `retrieval/pipeline/sources.py:43, 65, 83` rightly excludes all `postclass/` tests from Tutor retrieval (`_assert_not_postclass`), only the 28 slide chunks survive from `prepared/text/01-Accounting-101/`.

### Cause 2: Silent Loss of 2,818 Slide Images — Especially Real-Company Illustration Tables
In `prepare_corpus.py:25, 64-65`, `IMG_RE.sub("", line)` strips every Markdown image embed (`![](_assets/...)`) with **zero OCR or vision-model extraction**:
- Across the 7 active Classes, **2,818 slide images** were discarded (`76` in Accounting, `1,114` in Investment Philosophies, `692` in Corporate Life Cycle).
- In Class 1 Accounting, **55 of the 76 stripped images** sit inside the five Illustration decks (`session2A.pdf`–`session6A.pdf`), which are screenshots of Peloton, Netflix, Coca-Cola, Boeing, and Amazon financial statements.
- As a result, **65 of 142 Accounting slide pages (45.8%)** contain `<100` extracted characters (`session2A`: 9/13 pages, avg 153 chars/page; `session3A`: **13/15 pages [86.7%]**, avg 144 chars/page; `session4A`: **9/11 pages [81.8%]**, avg 160 chars/page).
- **Why the pipeline never flagged it**: `prepare_corpus.py:207-208` checks `alnum < 100` at the **whole-document** level rather than per page. That caught only 3 fully scanned PDFs (`Disneyraw.md`, `SPXraw.md`, `jetindiaFA.md`) and completely missed image-heavy slide decks whose slide headers push whole-file length above 100 chars.
- **Concrete example (`chunk.t1_slide_session2a.p05_06`, 180 chars total)** — the actual indexed chunk for Coca-Cola's 2019 income statement in `session2A.md`:
  ```markdown
  # A Mature Company: Coca Cola (2019)
  |1<br>2<br>3|
  |---|
  5
  # Revenue Breakdown for Coca Cola: By Geography
  <!-- Start of picture text -->
  1 2<br><!-- End of picture text -->
  6
  ```
  Every single revenue, COGS, operating-income, and geography number was stripped with the image, leaving only Damodaran's red callout numbers (`1`, `2`, `3`).

### Cause 3: `prepared/REPORT.md` Excludes Transcripts and Does Not Reflect the Active Retrieval Index
`prepared/REPORT.md` is generated solely by `prepare_corpus.py` (PDFs only). YouTube transcripts live separately under `transcripts/` (`prepared/transcripts/REPORT.md`: 336 videos / 6,004 chunks across 14 folders; `02_accounting`: 12 videos, 34,226 words).

Running the actual active ingestion pipeline (`PYTHONPATH=. RAGBOT_OFFLINE=1 python -m retrieval.cli ingest`) against `content/curriculum/corpus_sources.json` produces **4,149 chunks across 76 concepts** (zero `annual-report` PDFs, zero `postclass/` tests):

| Class (`track_id`) | Lecture Chunks | Slide Chunks | Sheet Chunks | Total Chunks | Share of Corpus |
|---|---:|---:|---:|---:|---:|
| `track.1_accounting` | 151 | 78 | 9 | **238** | 5.7% |
| `track.2_statistics` | 235 | 134 | 0 | **369** | 8.9% |
| `track.3_foundations` | 132 | 119 | 14 | **265** | 6.4% |
| `track.4_corporate_finance` | 480 | 460 | 0 | **940** | 22.7% |
| `track.5_valuation` | 289 | 275 | 0 | **564** | 13.6% |
| `track.6_investment_philosophies` | 601 | 472 | 0 | **1,073** | 25.9% |
| `track.7_corporate_life_cycle` | 453 | 247 | 0 | **700** | 16.9% |
| **Total** | **2,341** | **1,785** | **23** | **4,149** | **100.0%** |

In Accounting, transcripts contribute **74.5%** of all indexed characters (`260,816` chars total) and carry Illustration Lessons `2A`/`3A`/`4A` (`15`/`14`/`13` lecture chunks vs. just `4`/`2`/`3` collapsed slide chunks).

### Cause 4: Transcripts Do *Not* Fully Compensate for Missing Slide Exhibits
While transcripts recover Damodaran's verbal explanations, they introduce three severe quality limits for zero-finance Learners:
1. **Unpunctuated YouTube auto-captions dominate**: **10/12 (83.3%)** Accounting transcripts, **21/21 (100%)** Corporate Life Cycle transcripts, **20/25 (80%)** Valuation transcripts, **8/11 (72.7%)** Foundations transcripts, and **10/14 (71.4%)** Statistics transcripts have 0–8 periods across 2,200–3,500 words (raw speech streams with no sentence or paragraph boundaries).
2. **ASR mistranscriptions corrupt key finance terms**: e.g., `chunk.t1_lec_05_balance_sheets_asset_base_and_debt_due.s07` reads `"now when you look at current librarie..."` instead of `"current liabilities"`.
3. **Verbal commentary skips tabular figures**: Damodaran points at screen numbers (`"look at number two here"`) without reciting full line-item tables — so without slide OCR or linked structured datasets, the Tutor cannot verify line-by-line numbers for companies beyond the 3 companies (`KO`, `NFLX`, `PTON`) manually transcribed into `content/datasets/real_statements.json`.

---

## 4. Missing, Corrupted & Unindexed Primary Materials Inventory

### 4.1 Core 163-Lesson Defects (Highest Priority)
1. **2 missing core transcripts (`transcript_path: null` in `content/curriculum/corpus_sources.json`)**:
   - `session.3_03_cash_flows` (Foundations Lesson 3, YouTube [`y_T3kubRm7Q`](https://youtu.be/y_T3kubRm7Q)): `TranscriptsDisabled` on YouTube -> only **6 slide chunks** indexed, **0 lecture chunks**.
   - `session.4_16_investment_returns_loose_ends` (Corporate Finance Lesson 16): `NoTranscriptFound` -> slide chunks only.
2. **2 corrupted duplicate transcripts (propagated from live-site HTML typos)**:
   - `session.6_05_valuation_basics`: live [`webcastinvphil2025.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastinvphil2025.htm) Lesson 5 (labeled `"Session 5"` on site) links to Lesson 4's video (`nc6EKMUFPcc`). `transcripts/07_investment_philosophies_2025/05_valuation-the-basics.md` is a **100% byte-identical duplicate** (`28,018` chars) of `04_understanding-risk-iii-the-risk-in-equities.md`, contaminating Lesson 5's retrieval index with Risk lecture chunks.
   - `session.7_12_valuing_mature_firms`: live [`webcastCLC.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastCLC.htm) Lesson 12 (labeled `"Chapter 12"` on site) links to Lesson 11's video (`rioTguFIH3U`). `transcripts/04_corporate_life_cycle/12_valuing-and-pricing-mature-firms.md` is a **100% byte-identical duplicate** (`42,569` chars) of `11_valuing-and-pricing-high-growth-firms.md`, contaminating Lesson 12 with High-Growth valuation chunks.
   - *Fix path*: Locate the true Lesson 5 and Lesson 12 videos directly inside Damodaran's YouTube playlists (`PLUkh9m2BorqnZGADa8cTzeJblmrZY_SqP` and `PLUkh9m2BorqlpbJBd26UEawPHk0k9y04_`) and re-transcribe.
3. **2,818 stripped slide images across active Classes** (76 in Accounting, 55 in `2A`–`6A` Illustrations), with raw PNG/JPEG extracts already on disk in gitignored `assets/.../_assets/` (in `/Users/siddharth/Desktop/rag/assets/`).
4. **Class 7 (Corporate Life Cycle) has zero post-class tests** on live [`webcastCLC.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastCLC.htm) -> zero Mastery Test items in `content/items/`.

### 4.2 Unindexed Supplementary Materials (Ideal Fuel for Real-World Labs)
- **28 practical webcasts** on Damodaran's live pages (0 indexed):
  - 15 Corporate Finance *In-Practice Webcasts* ([`webcastcfonline.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastcfonline.htm)): 15 MP4s, 8 `.ppt`, 14 `.xls`, 11 SEC filings, 6 analytical PDFs.
  - 13 Valuation *Tools Webcasts* ([`webcastvalonline.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcastvalonline.htm)): 13 MP4s, 2 `.ppt`, 16 `.xls`/`.xlsx`, 5 SEC filings, 5 analytical PDFs, 1 blog post. (Note: 10+ `tools-webcast-*` transcripts already sit unindexed in `transcripts/11_val_mba_2025/` and `12_val_ug_2025/`.)
- **27 unique Excel workbooks** (`.xls`/`.xlsx` across CF & Valuation; 0 indexed; only 2 hand-curated JSON extracts exist in `content/datasets/real_statements.json` and `damodaran_2026.json`).
- **10 `.ppt` decks** (8 CF + 2 Valuation) never converted to Markdown.
- **27 unindexed PDFs already converted in `prepared/text/`** (`18` CF + `9` Valuation: 16 annual reports + 11 high-value practical guides such as `Reading10KPG.md`, `Disneyregression.md`, `multiplecalc.md`, `optiontodelay.md`, `dividendtradeoff.md`), plus 1 stray legacy duplicate `06-Investment-Philosophies/slides/session28__111.md`.
- **198 unindexed transcripts** in `transcripts/` (`08_invphil_older` 34, `09_cf_mba_2025` 36, `10_cf_ug_2016` 26, `11_val_mba_2025` 38, `12_val_ug_2025` 40, `13_cf_exec_2016` 12, `14_standalone` 12).
- **Statistics supplementary resources** on [`webcaststatistics.htm`](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/webcaststatistics.htm): 5 Statistical Tools notes, 4 book references, ~25 external articles.
- **Intentionally excluded (correct architecture boundary)**: 212 `postclass/` test/solution Markdown files in `prepared/text/`, strictly isolated from Tutor RAG by `_assert_not_postclass` (`retrieval/pipeline/sources.py:43, 65, 83`) and reserved for `assessment/`.

---

## 5. Beginner RAG Failure Diagnosis (`retrieval/service.py` & Callers)

### 5.1 Why `eval/retrieval_eval.json` Masks Real Beginner Failures
Running the offline harness (`PYTHONPATH=. RAGBOT_OFFLINE=1 python -m retrieval.cli eval --eval-path eval/retrieval_eval.json`) passes cleanly:
- `cases=68`, `recall@k=0.9559`, `expert(28)=1.0000`, `beginner(40)=0.9250` (misses: `b06`, `b20`, `b40`), `mrr=0.7917`, `concept_precision=1.0000`, `difficulty_compliance=1.0000`.

However, auditing `eval/retrieval_eval.json` against `retrieval/query_rewrite.py` and `agent/prefetch.py` reveals **three structural evaluation biases**:
1. **Eval filters are inverted from production**: `eval/retrieval_eval.json` passes oracle `concepts` on **40/40** beginner cases and `session_ids` on **0/40**. In production (`agent/prefetch.py:74-83`, `agent/tutor.py:112-125`), every default Tutor turn passes `session_ids=[session.session_id]` with `concepts=[]`.
2. **87.5% regex memorization**: **35 of 40** beginner eval queries directly trigger one of the 40 hardcoded regex patterns in `retrieval/query_rewrite.py:28-217` (`_EXPANSION_RULES`), which appear hand-tuned to the eval phrasing.
3. **Dead `llm_rewriter` hook + gated concept expansion**: `api/app.py:80-85` instantiates `RetrievalService` **without passing `llm_rewriter`** (`None` everywhere in production). Worse, `retrieval/query_rewrite.py:271` gates concept-slug expansion behind `if matched_phrases and concepts:` — so whenever an unseen plain-English query misses all 40 regexes, **zero rewriting happens at all**, even if `concepts` is provided.

### 5.2 Empirical Stress Test: 12 Unseen Plain-English Zero-Finance Queries
Testing 12 realistic zero-finance questions against the freshly built offline index (`4,149` chunks, `RetrievalService` with production defaults `llm_rewriter=None`, `DEFAULT_RELEVANCE_FLOOR=0.12`):

| # | Plain-English Beginner Query | Runtime Filter | Regex Fired? | Hits / Below Floor | Top-1 Chunk (`score`, `track`, `diff`, `kind`) | Concrete Failure Mode |
|---|---|---|---|---|---|---|
| **Q1** | *"Why can a shop make a profit on paper but still run out of cash to pay rent?"* | `session_ids=[1_04]` `d<=2` | Yes | 5 / 0 | `t1_lec_07_cashflow...s03` (`0.252`, T1, d=1, lecture) | Works (lucky match on `"profit.*paper"` regex). |
| **Q2** | *"When a company buys a delivery van, why doesn't the whole cost hit profit right away?"* | `session_ids=[1_02]` `d<=2` | **No** | 1 / 4 | `t1_lec_03_income...s04` (`0.128`, T1, d=1, lecture) | Barely clears floor (`0.128`); top hit is about **revenues**, not capex/depreciation. |
| **Q3** | *(Same delivery-van query inside Illustration Lesson `2A`)* | `session_ids=[1_02a]` `d<=2` | **No** | 2 / 3 | `t1_lec_04_income_ill...s04_p05` (`0.132`, T1, d=1, lecture) | Weak hit suppresses cross-lesson fallback (`agent/tutor.py:127`). |
| **Q4** | *"What were Coca-Cola's actual revenue and operating income numbers in 2019?"* | `session_ids=[1_02a]` `d<=2` | **No** | 5 / 0 | `t1_slide_session2a.p05_06` (`0.242`, T1, d=1, slide) | **Exhibit blackout**: `session_ids` filters out `real_statements.json` (`session_id=None`); top hit is a **180-char empty slide stub** (`1 2 3`) with **zero numbers**. |
| **Q5** | *(Same Coca-Cola query scoped to `tracks=[track.1_accounting]`)* | `tracks=[T1]` `d<=2` | **No** | 5 / 0 | `t1_sheet_real_statements.ko_income_statement` (`0.308`, T1, d=1, **sheet**) | **Control proof**: removing `session_ids` immediately surfaces audited KO 2017–2019 numbers at #1! |
| **Q6** | *"A gym member paid me for a full year upfront in January, why can't I count all of it as earnings today?"* | `session_ids=[1_02]` `d<=2` | **No** | **0 / 5** | **NONE** | **Total miss (0 hits)** inside the exact Lesson teaching accrual revenue recognition! Conversational phrasing misses all 40 regexes and dilutes lexical overlap below `0.12`. |
| **Q7** | *"If I owe my supplier money next month, where does that show up?"* | `session_ids=[1_03]` `d<=2` | **No** | 5 / 0 | `t1_lec_05_balance...s07` (`0.225`, T1, d=1, lecture) | **360-char truncation + ASR corruption**: chunk's first 360 chars discuss goodwill impairment, cutting off *before* `"current librarie"` (ASR typo for `"current liabilities"`). |
| **Q8** | *"How do I know if a company has too much debt compared to what it owns?"* | `session_ids=[1_00_preview]` `d<=2` | Yes | 1 / 1 | `t1_lec_01_intro...s01` (`0.158`, T1, d=1, lecture) | **Wrong-jargon rewrite + fallback suppression**: regex injects MBA jargon (`optimal capital structure... bankruptcy distress`); 1 off-topic intro hit suppresses fallback to Balance Sheets (`1_03`) / Ratios (`1_06`). |
| **Q9** | *"Why do tech startups give workers company stock instead of higher salaries, and does that hide real costs?"* | `session_ids=[1_05]` `d<=2` | **No** | **0 / 5** | **NONE** | **Total miss (0 hits)** inside Lesson 5 (*Accounting Inconsistencies*, which specifically teaches stock-based compensation)! Plain English misses `"stock-based compensation"` / `"SBC"`. |
| **Q10** | *"Why can't I just compare the share price of two companies to tell which one is cheaper?"* | `session_ids=[1_06]` `d<=2` | **No** | 3 / 2 | `t1_lec_11_ratios...s11` (`0.224`, T1, d=1, lecture) | Mid-sentence zero-overlap cut (`"of capital you invest..."`) discussing efficiency ratios, not share-price scaling / P/E. |
| **Q11** | *"Why does a dollar today matter more than a dollar five years from now?"* | `tracks=[T3]` `d<=2` | Yes | 5 / 0 | `t3_lec_06_tvm.s01` (`0.389`, T3, d=1, lecture) | Works (regex catches `"dollar today"` -> `"time value of money"`). |
| **Q12** | *"How do I check if a business earns good returns on the money put into it?"* | `concepts=[roe_and_roic]` `d<=2` | **No** | 5 / 0 | `t4_lec_15_inv_returns_i.s19` (`0.199`, **T4**, d=2, lecture) | **MBA jargon leakage**: top-1 and top-2 (`0.199`, `0.188`) are Corporate Finance MBA chunks on *"dollar economic surplus / EVA / cost of capital"* instead of Accounting Class 1. |

**Scorecard**: Only **3/12 (25%)** fired a rewrite rule; **9/12** exhibited a concrete retrieval defect (2 complete zero-hit misses, 1 verified-exhibit blackout, 2 off-topic hits suppressing fallback, 1 MBA jargon leak, 1 truncation/ASR cut, 2 low-precision misses).

### 5.3 Six Architectural Root Causes in `retrieval/` and `agent/`

1. **Brittle vocabulary bridge & unwired LLM rewriter (`retrieval/query_rewrite.py:28-217, 245-274`; `api/app.py:80-85`)**:
   - Relying on 40 static regexes fails on everyday phrasing (*"gym member paid upfront"*, *"give workers company stock"*, *"delivery van"*, *"owe my supplier"*).
   - `llm_rewriter` is never wired in `api/app.py:80-85`, and `query_rewrite.py:271` skips concept-label expansion unless a regex already matched (`if matched_phrases and concepts:`).
2. **Hard `session_ids` filter hides all `sheet` datasets and blocks cross-Lesson questions (`retrieval/service.py:117`; `retrieval/pipeline/sources.py:103-120`; `agent/prefetch.py:74-94`; `agent/tutor.py:112-137`)**:
   - Both `damodaran_2026.json` (14 chunks) and `real_statements.json` (9 chunks) are ingested with `session_id=None`. The defense-in-depth filter `if session_set is not None and chunk.session_id not in session_set: continue` (`retrieval/service.py:117`) **unconditionally drops all 23 verified financial-table chunks** on every default Tutor turn.
   - Fallback to Class-level retrieval (`if not res.found:`) **only triggers on zero hits** — meaning a single weak or off-topic hit inside the current Lesson (Q3, Q8) blocks fallback completely.
3. **Mismatched relevance floors & context-stripped neural reranking (`retrieval/service.py:19-20, 54-59`; `retrieval/adapters/pinecone_store.py:193-216`)**:
   - In production Pinecone (`bge-reranker-v2-m3`), `NEURAL_RELEVANCE_FLOOR = 0.01` (`service.py:20`) is near-zero: almost any chunk inside a 15–25 chunk Lesson scores `>= 0.01`, preventing `if not res.found:` fallback from ever firing and feeding irrelevant chunks to the Tutor.
   - `PineconeReranker.rerank` (`pinecone_store.py:212`) passes only `hit.chunk.text` to the reranker — stripping the `Concepts: / Title: / Locator:` metadata header that Stage 3 embedded (`retrieval/pipeline/enrich.py:32-34`).
   - Conversely, offline `DEFAULT_RELEVANCE_FLOOR = 0.12` drops legitimate verbose beginner queries when conversational words dilute lexical hit ratio (Q6, Q9).
4. **Coarse difficulty ceiling leaks MBA jargon & lacks Abstraction Ladder rung metadata (`retrieval/pipeline/enrich.py:12-30`; `agent/history.py:102, 160`)**:
   - `agent/history.py:102` computes `max_diff = min(5, max(2, concept.difficulty + 1))`. Even a `difficulty=1` Accounting beginner receives `max_difficulty=2`, opening retrieval to **724/940 Corporate Finance MBA chunks** (`_TRACK_DIFFICULTY_FLOOR["track.4_corporate_finance"] = 2`), as proven by Q12 (EVA / cost of capital).
   - Indexed chunks carry no pedagogical-rung metadata (`intuition` / `mechanics` / `real_company_exhibit`) to match the 3-rung **Abstraction Ladder**.
5. **Zero-overlap 1,350-char splits + aggressive 360-char Tutor truncation (`retrieval/pipeline/segment.py:57-83, 114-163`; `agent/prefetch.py:162`)**:
   - Slide merging (`< 90` chars, `segment.py:58, 63`) collapses un-OCR'd illustration decks into 2–4 stub heading chunks (`session3A.md`: 15 slides -> 2 chunks).
   - Unpunctuated auto-captions trigger `_split_word_windows(..., target_chars=1350)` (`segment.py:114-127`) with **zero overlap**, slicing sentences mid-thought (Q10), while stray decimals (`3.5%`) trigger erratic period-splitting (causing eval miss `b06`).
   - `agent/prefetch.py:162` slices every prefetched chunk to `[:360]` chars — **discarding ~73%** of every 1,350-char transcript chunk before the Tutor LLM ever sees it (Q7).
6. **Mandatory filter constraint on `Query` (`core/domain/retrieval.py:66-68`)**:
   - `Query` raises `ValueError` unless at least one of `concepts`, `session_ids`, or `tracks` is provided, forcing upstream callers to guess filter scope *before* semantic search sees the Learner's question.

---

## 6. Mastery Test Item Bank & Beginner Benchmark Audit

Auditing `content/items/track_{1..6}_items.json`, `assessment/sampler.py`, and `eval/beginner_benchmark/` reveals direct gaps for `#75`:

| Class File | Objectives | Total Items | Warmup Items (`*_warmup`) | Open-Ended `interpretation` Items | Gaps for Zero-Finance Learners |
|---|---:|---:|---:|---:|---|
| `track_1_items.json` (Accounting) | 10 (`2`–`6A`) | **53** | **2** (both on Lesson 2 only) | 22 (**20/25** in Illustrations `2A`–`6A`) | **9/10 Accounting objectives have 0 warmups**; Illustration tests reference real-company exhibits whose slide tables were stripped; Preview & Lesson 1 have `has_test=false`. |
| `track_2_items.json` (Statistics) | 13 | **65** | 0 | **47** (72.3%) | Heavy open-ended prose items; zero beginner warmups. |
| `track_3_items.json` (Foundations) | 11 | **53** | 0 | 24 | Zero warmups; Lesson 3 Cash Flows test has no matching lecture transcript in Tutor RAG. |
| `track_4_items.json` (Corp. Finance) | 35 | **177** | 0 | 78 | Zero warmups; MBA-scale dollar/case scenarios straight from `cfonlinetests`. |
| `track_5_items.json` (Valuation) | 25 | **129** | 0 | 64 | Zero warmups; heavily quantitative DCF/multiple problems. |
| `track_6_items.json` (Inv. Phil.) | 42 | **206** | 0 | 114 | Zero warmups; Lesson 5 test corresponds to corrupted duplicate transcript `6_05`. |
| `track_7` (Corporate Life Cycle) | **0** | **0** | **0** | **0** | **Missing file**: Damodaran published no post-class tests on `webcastCLC.htm`; all 21 CLC Lessons lack Mastery Tests. |
| **Total** | **136** | **683** | **2** | **349** | `assessment/ARCHITECTURE.md` says `681` (stale by 2 warmups). |

- **No difficulty tiering in `assessment/sampler.py`**: `AssessmentItem` has no `difficulty` or Abstraction-Ladder rung attribute; `sampler.py:88-105` sorts solely by `(seen_count, reviewed, -thin_mastery_score, item_id)`. Lesson 2's two warmups only appear first by alphabetical accident (`item.1_02_income_statements_a01_warmup` sorts before `..._01`).
- **Existing underused beginner assets in `eval/beginner_benchmark/`**:
  - `accounting_transfer.json`: **14 transfer questions** across **2 unfamiliar companies** (exact blueprint for Mastery Test transfer items).
  - `glossary.json`: **50 plain-English finance terms** (can directly seed plain-English query expansion / glossary tooltips).
  - `misconception_personas.json`: **6 zero-finance Accounting misconception personas** (can directly drive adversarial Tutor & RAG eval cases).

---

## 7. Concrete Implications for Tickets `#74` and `#75`

### For Ticket `#74` (Beginner RAG, Corpus Repair, and Tutor Grounding)
1. **Repair primary corpus defects before tuning retrieval**:
   - Run vision/OCR extraction over the existing slide PNGs (`assets/.../_assets/`, starting with the **76 Accounting images** — especially the 55 in `2A`–`6A` Illustrations) and replace whole-document `<100` char detection (`prepare_corpus.py:207-208`) with per-page image/table coverage validation.
   - Fix the **2 live-site-typo duplicate transcripts** (`session.6_05_valuation_basics`, `session.7_12_valuing_mature_firms`) from YouTube playlists and backfill the **2 missing transcripts** (`session.3_03_cash_flows`, `session.4_16_investment_returns_loose_ends`), plus run sentence-punctuation restoration on the unpunctuated YouTube auto-captions (10/12 Accounting, 21/21 CLC).
2. **Fix Lesson-scoping & dataset visibility immediately**:
   - Stop excluding `session_id=None` `sheet` chunks (`real_statements.json`, `damodaran_2026.json`) during Lesson-scoped retrieval (`retrieval/service.py:117`) — attach explicit `session_ids` (or allow Class-level `sheet` chunks alongside active Lesson chunks) so Coca-Cola/Netflix/Peloton verified numbers surface in `2A`–`6A` Illustrations.
   - Replace the zero-hit-only fallback (`if not res.found:`) with a **score-threshold / soft-boost hybrid** (boost current Lesson + current Class, calibrate neural floor well above `0.01`, pass `Concepts / Title / Locator` into `PineconeReranker`, and remove or relax the `[:360]` truncation in `agent/prefetch.py:162` to ~900–1,200 chars with overlapping ~600–800 char transcript windows).
3. **Replace hardcoded regex rewriting and widen difficulty/rung controls**:
   - Wire `llm_rewriter` (or a fast plain-English -> Damodaran-concept query expander backed by `eval/beginner_benchmark/glossary.json`) in `api/app.py`, remove the `if matched_phrases and concepts:` gate (`query_rewrite.py:271`), tighten `max_difficulty` for Class 1 beginners (`max_difficulty=1` or Class-scoped preference so Corporate Finance `d=2` EVA chunks don't outrank Accounting), tag chunks by **Abstraction Ladder** rung (`intuition` vs. `mechanics` vs. `exhibit`), and replace the overfit beginner eval with an unseen plain-English + runtime-filter (`session_ids`) benchmark.

### For Ticket `#75` (Curriculum Progression, Real-World Labs, and Mastery Tests)
1. **Design around Damodaran's natural Lesson pairs (Concepts + `A`-Illustrations) and unindexed practical webcasts**:
   - Accounting (`2`/`2A`–`6`/`6A`) and Statistics (`2`/`2A`–`6`/`6B`) already split theory from real-company illustrations, while Corporate Finance (15 *In-Practice*) and Valuation (13 *Tools*, 27 `.xls` spreadsheets, `Reading10KPG.md`) hold Damodaran's richest **Real-World Lab** material currently sitting unindexed outside `corpus_sources.json`.
   - Every Illustration Lesson (`2A`–`6A`) needs structured company statement JSON (extending `real_statements.json` beyond `KO`/`NFLX`/`PTON` to cover every company tested in `track_1_items.json`) so **Visuals** and **Real-World Labs** never depend on stripped slide screenshots.
2. **Bridge the Mastery Test difficulty cliff across all 7 Classes**:
   - Add explicit `difficulty` / rung metadata to `AssessmentItem` and update `assessment/sampler.py` so Mastery Tests reliably progress from plain-English intuitive checks (Rung 1–2 warmups) to unfamiliar-company transfer problems (`eval/beginner_benchmark/accounting_transfer.json` pattern) to verbatim Damodaran post-class questions (currently only 2 of 683 items are warmups, both on Lesson 2).
   - Address `20/25` open-ended `interpretation` items in Accounting `2A`–`6A` (and `47/65` in Statistics) by supplying exact company exhibit snippets alongside each question.
3. **Author Mastery Tests for Class 7 (The Corporate Life Cycle) and untestable intro Lessons**:
   - Damodaran's live `webcastCLC.htm` has **zero post-class tests** across all 21 Lessons (`track_7_items.json` does not exist). Ticket `#75` must decide whether to synthesize verified Class 7 Mastery Tests from the 21 CLC slides/transcripts (after fixing Lesson 12's duplicate transcript) and whether Accounting Lesson 1 (*Financial Statements: An Overview*) and Foundations Lesson 1 should receive lightweight diagnostic Mastery Tests (`has_test` is currently `false`).
