# Research: Curated FY2025/FY2026 SEC 10-K Company Library for Real-World Labs

- **Issue**: [#77](https://github.com/SiddharthMuramkar/rag/issues/77) (Parent map: [#66](https://github.com/SiddharthMuramkar/rag/issues/66); unblocks grilling ticket [#78](https://github.com/SiddharthMuramkar/rag/issues/78))
- **Date**: 2026-12-19
- **Status**: Complete (primary-source SEC EDGAR Form 10-K extraction + deterministic `core/finance/` verification + 60-month return/correlation audit)
- **Target Architecture**: `core/finance/statements.py`, `core/finance/adjustments.py`, `content/datasets/real_statements.json` (all monetary figures in `$ millions`; zero LLM arithmetic)
- **Canonical Vocabulary**: Strictly follows `GLOSSARY.md` (**Learner**, **Class**, **Lesson**, **Abstraction Ladder**, **Tutor**, **Visual**, **Mastery Test**, **Real-World Lab**, **Anchor Company**, **Decision Brief**).

---

## 1. Executive Summary & Curated Recommendation for #78

### 1.1 Research Question & Primary-Source Scope
Which **8–10 recognizable, non-financial US GAAP operating public companies** — distinct from Damodaran's 2019 `KO` / `NFLX` / `PTON` **Lesson** demos and excluding banks, insurers, REITs, IFRS 20-F filers, and captive-finance-distorted industrials/autos (`F`, `GM`, `DE`, `CAT`) — provide the cleanest, most pedagogically rich audited Form 10-K data across Diversified's four **Real-World Lab** archetypes (**Mature Cash-Cow**, **R&D-Heavy Growth**, **Inventory / Lease-Heavy Operator**, **Cyclical / Transition**)?

Because today is **December 19, 2026**, every candidate was extracted from its **most recent audited SEC Form 10-K** on EDGAR (`FilingSummary.xml` + audited `R*.htm` financial statement and footnote tables, plus multi-year XBRL `companyfacts` R&D history):
- **Non-calendar fiscal filers (`PG`, `MSFT`, `NVDA`, `COST`, `NKE`)**: Audited **FY2026 Form 10-K** (3-year IS/CF covering FY2024–FY2026; 2-year BS covering FY2025–FY2026).
- **Calendar-year fiscal filers (`LLY`, `CMG`, `XOM`, `DAL`, `INTC`)**: Audited **FY2025 Form 10-K** (3-year IS/CF covering FY2023–FY2025; 2-year BS covering FY2024–FY2025).

Every ratio, R&D capitalization, operating-lease capitalization, SBC adjustment, working-capital metric, and Lab 1.2 stress test in this report was computed **deterministically in Python** by importing `core.finance.adjustments` directly from this repository. All 10 audited balance sheets (`Assets == Liabilities + Equity`), Net Income → Cash Flow Statement top-line links, and Ending Cash + Restricted Cash reconciliations passed automated assertions with `$0` accounting discrepancy (within `<= $1M` SEC rounding).

### 1.2 Recommended Library Ranking for #78

To avoid sector bloat (only **25% Information Technology** in the Core 8; **30%** across all 10) while maximizing accounting-distortion contrast in Class 1 and low-correlation diversification contrast in Class 2, we recommend a **Tier 1 Core 8-Company Library** (exactly 2 per archetype across 6 GICS sectors) plus **2 Tier 2 Advanced/Expansion Candidates** (`NKE`, `INTC`) if #78 opts for a 10-company library:

| Tier | Rank | Ticker | Company | Archetype | GICS Sector | Audited FY | Starter **Anchor Company**? | Pedagogical Signature (Class 1 → Class 7) |
| :--- | :---: | :---: | :--- | :--- | :--- | :---: | :---: | :--- |
| **Tier 1 (Core 8)** | 1 | **COST** | Costco Wholesale | Inventory / Lease-Heavy | Consumer Staples | FY2026 | **Yes (#1)** | Membership fees (`$5,907M` = `50.6%` of EBIT); negative NCWC float (`-$16.1B`); `12.28x` capital turnover turns `3.85%` margin into `35.65%` ROIC. |
| **Tier 1 (Core 8)** | 2 | **CMG** | Chipotle Mexican Grill | Inventory / Lease-Heavy | Consumer Discr. | FY2025 | **Yes (#2)** | Crown-jewel ASC 842 showcase: `$0` funded debt vs. `$5,075.8M` operating leases (`1.79x` Book Equity) collapses ROIC `83.04% → 21.57%`; buybacks `167.6%` of FCF. |
| **Tier 1 (Core 8)** | 3 | **PG** | Procter & Gamble | Mature Cash-Cow | Consumer Staples | FY2026 | **Yes (#3)** | Clean textbook cash-cow baseline: `121.1%` OCF/NI, `100.7%` FCF payout, Goodwill+Intangibles `49.6%` of Assets, low-beta (`0.34`) Class 2 ballast. |
| **Tier 1 (Core 8)** | 4 | **MSFT** | Microsoft | Mature Cash-Cow | Info. Tech. | FY2026 | **Yes (#4)** | AI CapEx surge (`$44.5B → $115.9B`); hidden `$66.6B` finance leases flip Net Cash `-$36.5B` to Net Debt `+$52.0B`; `$329.1B` uncommenced leases; 5-yr R&D asset `$95.0B`. |
| **Tier 1 (Core 8)** | 5 | **LLY** | Eli Lilly | R&D-Heavy Growth | Health Care | FY2025 | Contrast / Adv. | True 10-yr pharma R&D cap (`$48.2B` Research Asset = `1.81x` Book Equity); OCF `81.5%` of NI (GLP-1 WC soak + `$17.4B` sales rebates); Beta `0.40`, near-zero corr vs Tech/Energy. |
| **Tier 1 (Core 8)** | 6 | **NVDA** | NVIDIA | R&D-Heavy Growth | Info. Tech. | FY2026 | Contrast / Adv. | Hyper-growth R&D (`+$10.9B` 5-yr EBIT uplift); OCF `$17.3B` *below* NI (`85.6%`) from `$8.9B` non-cash equity gains + `$26.7B` AR/Inv build; `$7.95B` RSU tax cash outflow; Beta `2.32`. |
| **Tier 1 (Core 8)** | 7 | **XOM** | Exxon Mobil | Cyclical / Transition | Energy | FY2025 | Contrast / Adv. | #1 Class 2 diversification superpower (Beta `0.20`, corr vs `SPY` `0.11`, vs `MSFT`/`LLY`/`CMG` negative); `$1,534M` capitalized interest trap hides `71.8%` of true interest cost; payout `158.8%` of FCF. |
| **Tier 1 (Core 8)** | 8 | **DAL** | Delta Air Lines | Cyclical / Transition | Industrials | FY2025 | Contrast / Adv. | Dramatic Lab 1.2 stress-test break (`-20%` rev → EBIT `-133.4%`, coverage `-2.29x`); `-$18.6B` prepayment float (`0.40x` current ratio); `$3,343M` variable leases; `$1,212M` non-cash investment gain. |
| **Tier 2 (Exp. 9–10)** | 9 | **NKE** | NIKE | Inventory / Lease-Heavy | Consumer Discr. | FY2026 | Contrast / Turnaround | Only positive-WC consumer retailer (`+$5.5B` NCWC, `$7.5B` inventory + `$1.1B` supplier finance); `32.74%` SBC/FCF; negative retained earnings (`-$155M`) with positive equity (`$14.9B`); breaks negative (`-104.9%`) in Lab 1.2 stress test. |
| **Tier 2 (Exp. 9–10)** | 10 | **INTC** | Intel | Cyclical / Transition | Info. Tech. | FY2025 | Advanced Distress | Rare **reverse-sign R&D capitalization** (`-$1,999.2M` EBIT when R&D is cut); negative EBIT (`-$2,214M`) masked by `+$5,553M` Altera gain & `+$9.7B` OCF from `$11.7B` D&A; `-$4.95B` FCF; `$16.1B` CHIPS/gov grants netting PP&E. |

**Recommendation for #78**: Ship the **Core 8** (`PG`, `MSFT`, `NVDA`, `LLY`, `COST`, `CMG`, `XOM`, `DAL`) as the launch **Real-World Lab** library, and strongly consider including **`NKE`** and **`INTC`** as optional **Advanced / Turnaround** cards (9–10 total) if the UI supports archetype filtering — specifically because `NKE` supplies the library's only cash-draining positive-WC inventory + high-SBC consumer turnaround (`32.7%` SBC/FCF), and `INTC` is the only company demonstrating **reverse-sign R&D capitalization** and true financial distress (negative EBIT + negative FCF funded by equity/CHIPS grants).

### 1.3 Recommended 4 Starter Anchor Companies (7-Class Progression Arc)
For a beginner **Learner** selecting a single **Anchor Company** to carry across all 7 **Classes** (from Class 1 Accounting through Class 7 Corporate Life Cycle and the final **Decision Brief**), we recommend restricting the default starter picker to these **4 companies** (all have positive Book Equity, intuitive consumer-relatable revenue engines, clean 3-statement reconciliations, and rich multi-Class storylines):

1. **`COST` (Costco — Starter Anchor #1)**: Highest beginner intuition ("club membership + razor-thin merchandise markup"). Teaches negative working-capital float and capital turnover in Class 1, steady `0.82` beta in Class 2, low-debt capital structure in Class 4, premium reinvestment/ROIC valuation in Class 5, and mature-growth durability in Class 7.
2. **`CMG` (Chipotle — Starter Anchor #2)**: Simplest single-concept operating model (company-owned restaurants, zero franchise/captive noise). Teaches the cleanest ASC 842 operating-lease lesson on Wall Street (`$0` debt vs. `$5.08B` leases) and aggressive buyback capital allocation (`167.6%` of FCF) without breaking Book Equity (`$2.83B` positive).
3. **`PG` (Procter & Gamble — Starter Anchor #3)**: Textbook Mature Cash-Cow benchmark. Teaches steady operating margins (`22.7%`), high Goodwill/Intangibles (`49.6%` of assets from historical M&A like Gillette), `100.7%` FCF shareholder yield, defensive Class 2 low-beta ballast (`0.34`), and mature-stage terminal value math in Classes 5 & 7.
4. **`MSFT` (Microsoft — Starter Anchor #4)**: Familiar mega-cap software/cloud compounder transitioning through an unprecedented AI CapEx cycle (`$115.9B` FY26 CapEx). Teaches R&D capitalization (`$95.0B` research asset), SBC dilution (`18.5%` of FCF), hidden `$66.6B` finance leases, and `$329.1B` off-balance-sheet uncommenced datacenter commitments.

*Why `NVDA`, `LLY`, `XOM`, `DAL`, `NKE`, and `INTC` work better as unlocked/contrast peers than beginner starter **Anchor Companies***: `NVDA` (`104%` ROIC, `$13B` Groq deal) and `LLY` (`$17.4B` pharma rebates, `$2.9B` IPR&D) have extreme hyper-growth valuation quirks; `XOM` (joint-venture equity affiliates, commodity pricing) and `DAL` (cyclical airline fuel/loyalty accounting) have sector-specific income statements; `NKE` (negative retained earnings, turnaround) and `INTC` (operating losses, CHIPS grants, `98.3%` distorted tax rate) require solid accounting fundamentals first.

### 1.4 Recommended Anchor + Contrast Peer Pairings (Lab 1.1 & Lab 1.2)

| **Real-World Lab** | Starter **Anchor Company** | Recommended Contrast Peer | Pedagogical Contrast Unlocked |
| :--- | :---: | :---: | :--- |
| **Lab 1.1** (*Follow the Cash: Is This Profit Real?*) | **COST** (`171.4%` OCF/NI; `-$16.1B` NCWC float) | **NVDA** (`85.6%` OCF/NI; `$17.3B` gap from equity gains + AR/Inv build) or **LLY** (`81.5%` OCF/NI; GLP-1 WC soak) | Same label ("profitable grower"), opposite cash-conversion mechanics: customer/supplier prepayment float vs. hyper-growth receivables & inventory absorption. |
| **Lab 1.1** (*Follow the Cash*) | **PG** (`121.1%` OCF/NI; `$15.1B` FCF; `3.5%` SBC/FCF) | **INTC** (`+$26M` NI, `-$2.2B` EBIT, `+$9.7B` OCF from `$11.7B` D&A, `-$4.95B` FCF) | Teaches why positive OCF does NOT equal healthy cash generation when maintenance/fab CapEx dwarfs D&A and divestiture gains mask operating losses. |
| **Lab 1.1** (*Follow the Cash*) | **CMG** (`137.6%` OCF/NI; `8.3%` SBC/FCF; `167.6%` buybacks) | **NKE** (`92.3%` OCF/NI; `32.7%` SBC/FCF; dividends `110.2%` of FCF; `$1.1B` supplier finance) | Contrasts genuine excess cash returned via buybacks against SBC-inflated OCF and an under-covered dividend funded alongside supplier-finance AP. |
| **Lab 1.2** (*Would You Lend To or Own?*) | **CMG** (`$0` bond debt vs. `$5.08B` op leases; ROIC `83.0% → 21.6%`) | **DAL** (`$14.1B` debt + `$6.2B` op leases; `-20%` rev → EBIT `-133.4%`, cov `-2.29x`) | Both are lease-heavy operators; compares a resilient zero-bond restaurant chain against high fixed-cost airline leverage that breaks in a downturn. |
| **Lab 1.2** (*Would You Lend To or Own?*) | **MSFT** (`$40.3B` headline debt vs. `$128.8B` full econ debt + `$329.1B` uncommenced) | **PG** (`$34.1B` clean debt + `$0.9B` leases; `21.4x → 11.9x` stressed coverage) | Shows how "net cash" tech giants can silently become `$52.0B` net-debt operators via datacenter finance leases buried in "Other liabilities". |
| **Lab 1.2** (*Would You Lend To or Own?*) | **COST** (`80.6x → 27.0x` stressed cov; `3.85%` thin margin, `12.3x` turnover) | **XOM** (`55.6x` headline cov vs. `13.8x → 4.5x` all-in cov incl. `$1.53B` cap interest) or **NKE** (`11.8x → -0.57x` stressed cov) | Contrasts thin-margin high-turnover resilience against hidden capitalized interest (`XOM`) and fixed-overhead operating leverage (`NKE`). |

### 1.5 Screened Backups & Verified Exclusion Ledger

| Category | Ticker(s) | Audited Filing / Evidence | Exact Decision & Rationale |
| :--- | :--- | :--- | :--- |
| **Backup #1 (Swap for MSFT/NVDA)** | **GOOGL** | FY2025 10-K (`2025-12-31`, filed `2026-02-05`, Acc `0001652044-26-000018`): Rev `$402,836M`, EBIT `$129,039M`, R&D `$61,087M`, NI `$132,170M` (boosted by `$24,620M` non-cash securities gain so NI > EBIT!), OCF `$164,713M`, CapEx `$91,447M`, FCF `$73,266M`, SBC `$24,953M` (`34.1%` of FCF), `$58.5B` uncommenced leases (`$5.8B` curr + `$52.7B` noncurr, `R64.htm`), corr vs `XOM` `-0.23`. | **Strong Backup**: Cleanest direct substitute if #78 wants lower tech-pair correlation (`corr(GOOGL, NVDA) = 0.48` vs. `corr(MSFT, NVDA) = 0.62`) or even higher SBC/FCF (`34.1%`). Held as backup only to keep Tech/Comm Services capped at 30% of the slate (and `GOOGL` has 7 passing mentions in `track_*.json`). |
| **Backup #2 (Swap for COST)** | **WMT** | FY2026 10-K (`2026-01-31`, filed `2026-03-13`, Acc `0000104169-26-000055`): Rev `$713,163M`, EBIT `$29,825M`, NI `$22,270M`, Equity `$105,887M`, Op Leases `6.7%` disc rate. | **Redundant Backup**: High correlation with `COST` (`r = +0.68`) and duplicates negative-WC big-box retail; `COST` has the cleaner membership-fee profit story. |
| **Excluded — Negative Book Equity** | **SBUX** | FY2026 10-K (`2026-09-27`, filed `2026-11-12`, Acc `0000829224-26-000162`): Rev `$37,910.6M`, EBIT `$3,691.1M`, NI `$2,526.1M`, **Total Shareholders' Deficit `-$7,669.1M`** (Retained deficit `-$8,583.7M`). | **Excluded**: Negative Book Equity breaks beginner ROE (`-32.9%` despite positive profit) and Invested Capital intuition; `CMG` delivers a cleaner restaurant ASC 842 showcase with positive equity (`$2,830.6M`). |
| **Excluded — Buyback-Crushed Equity** | **HD** | FY2026 10-K (`2026-02-01`, filed `2026-03-18`, Acc `0001628280-26-019436`): Rev `$164,683M`, EBIT `$20,890M`, NI `$14,156M`, **Treasury Stock `-$95,971M`** crushed Book Equity to `$1,044M` (FY24) / `$6,640M` (FY25) / `$12,813M` (FY26, ROE `110.5%`, only rebounding due to buyback pause after M&A). | **Excluded**: Distorted triple-digit/quadruple-digit ROE from historical leveraged buybacks (`MCD` and `LOW` suffer the same negative-equity distortion). |
| **Excluded — Curriculum Overlap** | **KO, NFLX, PTON, DIS, PEP, AAPL** | Exact regex audit of `content/sessions/track_*.json`: `KO` (748 mentions; 66 in Class 1), `NFLX` (437; 70 in Class 1), `PTON` (55; 27 in Class 1), `DIS` (421; 392 in Class 4, 21 in Class 2), `PEP` (133 across Classes 2/4/5/6/7), `AAPL` (51; 45 in Class 2). | **Excluded**: Reserved for Damodaran **Lesson** examples so **Real-World Labs** test transfer on fresh companies rather than repeating lecture numbers. |
| **Excluded — Structural / Accounting Scope** | Banks, Insurers, REITs, Foreign 20-F (IFRS), Captive-Finance Industrials (`F`, `GM`, `DE`, `CAT`) | Non-comparable working capital, debt-as-raw-material (financials), IFRS 16 vs. US GAAP ASC 842 lease presentation (20-F), or consolidated balance sheets heavily commingled with financing-subsidiary receivables & debt (`F`/`GM`/`DE`/`CAT`). | **Excluded**: Out of scope for beginner non-financial US GAAP **Real-World Labs**. |

---

## 2. Master SEC Filing Registry & Curriculum Overlap Audit

All 10 primary candidates are US GAAP SEC Form 10-K filers fetched directly from `https://data.sec.gov/submissions/` and `https://www.sec.gov/Archives/edgar/data/` (audited `FilingSummary.xml` + `R*.htm` tables). Zero candidates appear in Class 1 (`track_1_accounting.json`); 8 of 10 have **zero mentions across all 7 Classes**.

| Ticker | Legal Name | Archetype | GICS Sector | CIK | Audited FY (End Date) | Filing Date | Accession # | SEC Form 10-K Link | Curriculum Overlap (`track_*.json`) |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **PG** | The Procter & Gamble Company | Mature Cash-Cow | Consumer Staples | `0000080424` | FY2026 (`2026-06-30`) | `2026-08-04` | `0000080424-26-000103` | [10-K](https://www.sec.gov/Archives/edgar/data/80424/000008042426000103/pg-20260630.htm) | 11 (0 in Class 1; passing Class 5 M&A/Gillette ref) |
| **MSFT** | Microsoft Corporation | Mature Cash-Cow | Information Technology | `0000789019` | FY2026 (`2026-06-30`) | `2026-07-29` | `0001193125-26-323660` | [10-K](https://www.sec.gov/Archives/edgar/data/789019/000119312526323660/msft-20260630.htm) | 18 (0 in Class 1; 9 Class 4, 8 Class 6, 1 Class 3) |
| **NVDA** | NVIDIA Corporation | R&D-Heavy Growth | Information Technology | `0001045810` | FY2026 (`2026-01-25`) | `2026-02-25` | `0001045810-26-000021` | [10-K](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000021/nvda-20260125.htm) | 0 (clean across all 7 Classes) |
| **LLY** | Eli Lilly and Company | R&D-Heavy Growth | Health Care | `0000059478` | FY2025 (`2025-12-31`) | `2026-02-12` | `0000059478-26-000013` | [10-K](https://www.sec.gov/Archives/edgar/data/59478/000005947826000013/lly-20251231.htm) | 0 (clean across all 7 Classes) |
| **COST** | Costco Wholesale Corporation | Inventory / Lease-Heavy Operator | Consumer Staples | `0000909832` | FY2026 (`2026-08-30`) | `2026-10-07` | `0000909832-26-000093` | [10-K](https://www.sec.gov/Archives/edgar/data/909832/000090983226000093/cost-20260830.htm) | 0 (clean across all 7 Classes) |
| **CMG** | Chipotle Mexican Grill, Inc. | Inventory / Lease-Heavy Operator | Consumer Discretionary | `0001058090` | FY2025 (`2025-12-31`) | `2026-02-04` | `0001058090-26-000009` | [10-K](https://www.sec.gov/Archives/edgar/data/1058090/000105809026000009/cmg-20251231.htm) | 0 (clean across all 7 Classes) |
| **NKE** | NIKE, Inc. | Inventory / Lease-Heavy Operator | Consumer Discretionary | `0000320187` | FY2026 (`2026-05-31`) | `2026-07-15` | `0000320187-26-000088` | [10-K](https://www.sec.gov/Archives/edgar/data/320187/000032018726000088/nke-20260531.htm) | 0 (clean across all 7 Classes) |
| **XOM** | Exxon Mobil Corporation | Cyclical / Transition | Energy | `0000034088` | FY2025 (`2025-12-31`) | `2026-02-18` | `0000034088-26-000045` | [10-K](https://www.sec.gov/Archives/edgar/data/34088/000003408826000045/xom-20251231.htm) | 0 (clean across all 7 Classes) |
| **DAL** | Delta Air Lines, Inc. | Cyclical / Transition | Industrials | `0000027904` | FY2025 (`2025-12-31`) | `2026-02-11` | `0000027904-26-000013` | [10-K](https://www.sec.gov/Archives/edgar/data/27904/000002790426000013/dal-20251231.htm) | 0 (clean across all 7 Classes) |
| **INTC** | Intel Corporation | Cyclical / Transition | Information Technology | `0000050863` | FY2025 (`2025-12-27`) | `2026-01-23` | `0000050863-26-000011` | [10-K](https://www.sec.gov/Archives/edgar/data/50863/000005086326000011/intc-20251227.htm) | 0 (clean across all 7 Classes) |
| GOOGL *(Backup #1)* | Alphabet Inc. | R&D-Heavy Growth | Comm. Services | `0001652044` | FY2025 (`2025-12-31`) | `2026-02-05` | `0001652044-26-000018` | [10-K](https://www.sec.gov/Archives/edgar/data/1652044/000165204426000018/goog-20251231.htm) | 7 (1 Class 1, 3 Class 2, 3 other) |
| WMT *(Backup #2)* | Walmart Inc. | Inv. / Lease-Heavy | Consumer Staples | `0000104169` | FY2026 (`2026-01-31`) | `2026-03-13` | `0000104169-26-000055` | [10-K](https://www.sec.gov/Archives/edgar/data/104169/000010416926000055/wmt-20260131.htm) | 0 (clean; redundant w/ COST `r=0.68`) |
| SBUX *(Excluded)* | Starbucks Corp. | Inv. / Lease-Heavy | Consumer Discr. | `0000829224` | FY2026 (`2026-09-27`) | `2026-11-12` | `0000829224-26-000162` | [10-K](https://www.sec.gov/Archives/edgar/data/829224/000082922426000162/sbux-20260927.htm) | 0 (excluded: `-$7,669.1M` Equity) |
| HD *(Excluded)* | The Home Depot, Inc. | Inv. / Lease-Heavy | Consumer Discr. | `0000354950` | FY2026 (`2026-02-01`) | `2026-03-18` | `0001628280-26-019436` | [10-K](https://www.sec.gov/Archives/edgar/data/354950/000162828026019436/hd-20260201.htm) | 0 (excluded: `-$96.0B` Treasury) |

---

## 3. Cross-Company Deterministic Verification (`core/finance/`)

Every metric below was generated directly by executing `core.finance.adjustments.compute_accounting_ratios`, `compute_rd_capitalization`, and `compute_lease_capitalization` against audited SEC 10-K inputs. Note on conventions: **Cash** nets both Cash & Cash Equivalents and Short-Term Marketable Securities (where reported) when computing Invested Capital (`Book Equity + Debt - Cash & ST Investments`) and Quick Ratio; **Basis A (Headline Debt)** uses only explicit balance-sheet short-term + long-term debt lines, whereas **Basis B (Full Economic Debt)** adds all ASC 842 on-balance-sheet operating lease liabilities AND finance lease liabilities buried inside "Other liabilities" (`MSFT $66,594M`, `COST $1,413M`).

### 3.1 Core Accounting Ratios: Basis A (Headline Debt) vs. Basis B (Full Economic Debt)

| Ticker | Headline Debt ($M) | On-BS Op + Extra Fin Leases ($M) | Full Econ Debt ($M) | Cash & ST Inv ($M) | Net Debt: Basis A → B ($M) | Tax Rate Used | ROE | Op Margin | Invested Cap: A → B ($M) | After-Tax ROIC: A → B | Cap. Turn (B) | Gross Int. Cov. | Debt/EBITDA: A → B | Current / Quick |
| :---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | :---: | :---: | ---: | ---: | :---: | :---: |
| **PG** | $34,138 | $887 | $35,025 | $9,942 | $24,196 → $25,083 | 20.8% | 29.7% | 22.7% | $78,507 → $79,394 | **19.9% → 19.7%** | 1.10x | 22.52x | 1.49x → 1.53x | 0.68x / 0.41x |
| **MSFT** | $40,294 | $88,519 | $128,813 | $76,843 | -$36,549 → $51,970 | 19.4% | 30.2% | 46.8% | $405,838 → $494,357 | **30.8% → 25.3%** | 0.67x | 50.88x | 0.21x → 0.66x | 1.23x / 0.93x |
| **NVDA** | $8,468 | $2,944 | $11,412 | $62,556 | -$54,088 → -$51,144 | 15.1% | 76.3% | 60.4% | $103,205 → $106,149 | **107.2% → 104.3%** | 2.03x | 503.42x | 0.06x → 0.09x | 3.91x / 3.14x |
| **LLY** | $42,503 | $1,362 | $43,865 | $7,268 | $35,235 → $36,597 | 19.8% | 77.8% | 40.4% | $61,770 → $63,132 | **34.2% → 33.4%** | 1.03x | 29.39x | 1.50x → 1.55x | 1.58x / 0.71x |
| **COST** | $6,162 | $4,019 | $10,181 | $21,301 | -$15,139 → -$11,120 | 24.7% | 25.8% | 3.9% | $20,664 → $24,683 | **42.6% → 35.6%** | 12.28x | 80.59x | 0.43x → 0.71x | 1.06x / 0.57x |
| **CMG** | $0.0 | $5,075.8 | $5,075.8 | $1,049.1 | -$1,049.1 → $4,026.7 | 23.6% | 54.3% | 16.2% | $1,781.5 → $6,857.3 | **83.0% → 21.6%** | 1.74x | N/A | 0.00x → 2.21x | 1.23x / 1.01x |
| **NKE** | $7,942 | $3,091 | $11,033 | $9,027 | -$1,085 → $2,006 | 20.3% | 20.9% | 8.2% | $13,780 → $16,871 | **22.0% → 17.9%** | 2.75x | 11.76x | 1.75x → 2.43x | 1.96x / 1.19x |
| **XOM** | $43,537 | $6,834 | $50,371 | $10,681 | $32,856 → $39,690 | 27.9% | 11.2% | 10.3% | $299,482 → $306,316 | **8.1% → 7.9%** | 1.06x | 55.62x | 0.73x → 0.85x | 1.15x / 0.76x |
| **DAL** | $14,112 | $6,162 | $20,274 | $4,310 | $9,802 → $15,964 | 19.1% | 24.0% | 9.2% | $30,655 → $36,817 | **15.4% → 12.8%** | 1.72x | 6.85x | 1.71x → 2.45x | 0.40x / 0.26x |
| **INTC** | $46,585 | $391 | $46,976 | $37,416 | $9,169 → $9,560 | 21.0%* | 0.0% | -4.2% | $135,529 → $135,920 | **-1.3% → -1.3%** | 0.39x | -2.03x | 4.91x → 4.95x | 2.02x / 1.31x |

> *`INTC` effective tax rate in FY2025 was `98.33%` (`$1,531M` tax on `$1,557M` pretax income due to foreign taxes and U.S. valuation allowances); statutory `21.0%` is used for NOPAT/ROIC so operating returns are not distorted by one-time tax noise. `CMG` has `$0` funded debt (`interest_coverage = N/A` on headline basis; `7.96x` on all-in imputed-lease-interest basis — see §3.3 & §3.5). `MSFT` Net Debt flips by **`+$88.5B`** (`-$36.5B` net cash → `+$52.0B` net debt) once hidden finance & operating leases are included!*

### 3.2 R&D Capitalization Audit (`compute_rd_capitalization`)

Using multi-year audited SEC XBRL R&D histories (standard 5-year amortizable life across Tech/Industrial/Staples, plus Damodaran's 10-year pharmaceutical life for `LLY` alongside 5-year for direct comparison). `COST`, `CMG`, `NKE`, and `DAL` report zero/immaterial R&D.

| Ticker (Life) | Current R&D ($M) | Past R&D Series ($M, oldest→newest) | R&D Amort. ($M) | Research Asset ($M) | Net EBIT Adj. ($M) | Op Margin: Pre → Post | Book Equity: Pre → Post ($M) | After-Tax ROIC (Basis B): Pre → Post |
| :--- | ---: | :--- | ---: | ---: | ---: | :---: | :---: | :---: |
| **NVDA (5-yr)** | $18,497 | `3,924, 5,268, 7,339, 8,675, 12,914` | $7,624.0 | **$38,022.4** | **+$10,873.0** | 60.4% → 65.4% | $157,293 → $195,315.4 | 104.3% → 83.2% |
| **LLY (5-yr)** | $13,337 | `5,976, 6,931, 7,191, 9,313, 10,991` | $8,080.4 | **$31,980.1** | **+$5,256.6** | 40.4% → 48.4% | $26,535 → $58,515.1 | 33.4% → 26.6% |
| **LLY (10-yr Pharma)** | $13,337 | `10-yr: 4,796 … 9,313, 10,991` | $6,625.1 | **$48,163.1** | **+$6,711.9** | 40.4% → 50.6% | $26,535 → $74,698.1 | 33.4% → 23.8% |
| **MSFT (5-yr)** | $35,562 | `20,716, 24,512, 27,195, 29,510, 32,488` | $26,884.2 | **$95,038.8** | **+$8,677.8** | 46.8% → 49.4% | $442,387 → $537,425.8 | 25.3% → 22.4% |
| **INTC (5-yr — Reverse!)** | $13,774 | `13,556, 15,190, 17,528, 16,046, 16,546` | $15,773.2 | **$46,687.6** | **-$1,999.2** | -4.2% → -8.0% | $126,360 → $173,047.6 | -1.3% → -1.8% |
| **PG (5-yr)** | $2,100 | `1,900, 2,000, 2,000, 2,000, 2,100` | $2,000.0 | **$6,180.0** | **+$100.0** | 22.7% → 22.8% | $54,311 → $60,491.0 | 19.7% → 18.4% |
| **XOM (5-yr)** | $1,200 | `1,016, 843, 824, 900, 1,000` | $916.6 | **$3,038.2** | **+$283.4** | 10.3% → 10.4% | $266,626 → $269,664.2 | 7.9% → 7.9% |

> **Key Pedagogical Insight for Class 1 & Class 5**: Capitalizing R&D raises Operating Margin for *growing* R&D spenders (`NVDA +5.0 pp`, `LLY +10.3 pp` on 10-yr life, `MSFT +2.6 pp`) while **lowering** after-tax ROIC (`NVDA 104.3% → 83.2%`, `LLY 33.4% → 23.8%`) because the unamortized Research Asset expands Invested Capital dramatically (`LLY`'s `$48.2B` 10-yr Research Asset is **`1.81x`** its stated Book Equity!). Conversely, **`INTC`** demonstrates the rare **reverse-sign case**: when a company *cuts* R&D (`$16.5B → $13.8B`), prior-year amortization (`$15,773.2M`) exceeds current R&D (`$13,774.0M`), **reducing** EBIT by `-$1,999.2M` (margin `-4.2% → -8.0%`)!

### 3.3 Operating Lease Capitalization, ASC 842 Double-Count Audit & Off-BS Uncommenced Leases

Under **ASC 842** (effective post-2019), operating lease liabilities are **already capitalized on US GAAP balance sheets** — unlike pre-2019 10-Ks (`KO`/`NFLX`/`PTON` in Damodaran's 2019 slides). Calling `core/finance/adjustments.py:compute_lease_capitalization` blindly on a post-ASC 842 company that already counts operating leases in Total Debt **double-counts the lease debt**. However, the **Income Statement still records a single straight-line operating lease expense** inside Operating Costs (embedding imputed lease interest above EBIT), AND **not-yet-commenced leases remain 100% off-balance-sheet** in the Leases footnote!

Below, we run each company's exact audited Year 1–5 + `Thereafter` undiscounted operating lease schedule through `compute_lease_capitalization` using Damodaran's standard lump-sum spread (`n_after = round(Thereafter / avg(Y1..Y5))`) and compare the engine PV against the 10-K audited PV:

| Ticker | Disc. Rate / Term | Y1–Y5 & Thereafter ($M) | Spread (`n_after`) | Engine PV vs. 10-K PV ($M) | PV Diff | Double-Count Debt Hazard ($M) | Imputed Lease Int. ($M) | Post-ASC 842 Adj. EBIT ($M / Uplift) | **Off-BS Uncommenced Leases ($M)** |
| :---: | :---: | :--- | :---: | :---: | ---: | ---: | ---: | :---: | ---: |
| **PG** | 5.60% / 6.0y | 246, 205, 171, 126, 82 + `198` | 1 yr (6t) | $869 vs. $887 | -2.08% | $35,894 | $49.7 | $19,798 (`+0.25%`) | $0 |
| **MSFT** | 3.70% / 6.0y | 6,082, 4,334, 3,146, 2,612, 2,316 + `6,216` | 2 yr (7t) | $21,816 vs. $21,925 | -0.50% | $150,629 | $811.2 | $156,048 (`+0.52%`) | **$329,100** |
| **NVDA** | 4.38% / 8.8y | 493, 485, 457, 381, 314 + `1,494` | 4 yr (9t) | $2,978 vs. $2,944 | +1.16% | $14,390 | $128.9 | $130,516 (`+0.10%`) | **$22,700** |
| **LLY** | 4.70% / 8.0y | *Omitted in 10-K (immaterial)* | N/A | N/A vs. $1,362 | N/A | $45,227 | $64.0 | $26,366 (`+0.24%`) | $0 |
| **COST** | 3.20% / 19.0y | 252, 258, 226, 204, 186 + `2,399` | 11 yr (16t) | $2,736 vs. $2,606 | +4.98% | $12,917 | $83.4 | $11,768 (`+0.71%`) | **$1,667** |
| **CMG** | 5.48% / 14.1y | 521, 569, 553, 537, 513 + `4,781` | 9 yr (14t) | $5,134.8 vs. $5,075.8 | +1.16% | $10,210.6 | $278.1 | $2,213.9 (`+14.37%`) | $834.4 |
| **NKE** | 3.60% / 7.7y | 564, 553, 512, 456, 361 + `1,146` | 2 yr (7t) | $3,129 vs. $3,091 | +1.24% | $14,162 | $111.3 | $3,908 (`+2.93%`) | $77 |
| **XOM** | 4.70% / 8.0y | 2,189, 1,609, 1,042, 502, 402 + `2,237` | 2 yr (7t) | $6,864 vs. $6,834 | +0.44% | $57,235 | $321.2 | $33,859 (`+0.96%`) | **$3,800** |
| **DAL** | 4.21% / 12.0y | 1,020, 967, 846, 641, 508 + `3,784` | 5 yr (10t) | $6,299 vs. $6,162 | +2.22% | $26,573 | $259.4 | $6,081 (`+4.46%`) | $0 |
| **INTC** | 4.70% / 6.7y | 94, 74, 63, 46, 45 + `100` | 2 yr (7t) | $360 vs. $391 | -7.82% | $47,336 | $18.4 | -$2,196 (`+0.83%`) | $0 |

> **Verification Result**: Our Damodaran spread matches audited 10-K discounted PVs within **`-2.1%` to `+2.2%`** for 7 of 9 companies (`COST` `+4.98%` due to 19-year tail; `INTC` `-7.82%` on tiny `$391M` leases). Look at two headline Lab discoveries: (1) **`CMG`** gets a massive **`+14.37%` EBIT uplift** (`+$278.2M` imputed lease interest) because its entire debt structure is leases; (2) **`MSFT`** discloses **`$329.1 BILLION`** in signed *not-yet-commenced* datacenter leases (`R89.htm`, 1–20 year terms) and **`NVDA`** discloses **`$22.7 BILLION`** (`R87.htm`) — completely absent from their Balance Sheets!

### 3.4 Cash Conversion, SBC Dilution & Working-Capital Float

| Ticker | Net Income ($M) | OCF ($M) | OCF / NI | CapEx ($M) | Headline FCF ($M) | SBC ($M) | SBC % Rev / OCF / FCF | SBC-Adj. FCF ($M) | RSU Tax Outflow ($M) | NCWC ($M) | NCWC % Rev | Total Payout ($M) | Payout % FCF |
| :---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **PG** | $16,144 | $19,556 | 121.1% | $4,409 | $15,147 | $524 | 0.60% / 2.7% / 3.5% | **$14,623** | $0 | -$10,886 | -12.5% | $15,260 | 100.7% |
| **MSFT** | $133,749 | $182,935 | 136.8% | $115,948 | $66,987 | $12,405 | 3.74% / 6.8% / 18.5% | **$54,582** | $0 | -$19,048 | -5.7% | $48,716 | 72.7% |
| **NVDA** | $120,067 | $102,718 | 85.6% | $6,042 | $96,676 | $6,386 | 2.96% / 6.2% / 6.6% | **$90,290** | $7,948 | $32,257 | +14.9% | $41,060 | 42.5% |
| **LLY** | $20,640 | $16,813 | 81.5% | $7,841 | $8,972 | $626 | 0.96% / 3.7% / 7.0% | **$8,346** | $0 | $14,990 | +23.0% | $9,492 | 105.8% |
| **COST** | $9,226 | $15,817 | 171.4% | $6,435 | $9,382 | $924 | 0.30% / 5.8% / 9.8% | **$8,458** | $361 | -$16,137 | -5.3% | $3,306 | 35.2% |
| **CMG** | $1,535.8 | $2,113.9 | 137.6% | $666.3 | $1,447.6 | $119.5 | 1.00% / 5.7% / 8.3% | **$1,328.0** | $49.5 | -$467.9 | -3.9% | $2,425.5 | 167.6% |
| **NKE** | $3,108 | $2,868 | 92.3% | $684 | $2,184 | $715 | 1.54% / 24.9% / 32.7% | **$1,469** | $0 | $5,507 | +11.9% | $2,553 | 116.9% |
| **XOM** | $29,764 | $51,970 | 174.6% | $28,358 | $23,612 | $1,000 | 0.31% / 1.9% / 4.2% | **$22,612** | $0 | $11,609 | +3.6% | $37,504 | 158.8% |
| **DAL** | $5,005 | $8,342 | 166.7% | $4,499 | $3,843 | $313 | 0.49% / 3.8% / 8.1% | **$3,530** | $0 | -$18,552 | -29.3% | $440 | 11.4% |
| **INTC** | $26 | $9,697 | NM (`$9.7B` vs `$26M`) | $14,646 | -$4,949 | $2,434 | 4.61% / 25.1% / NM (Neg FCF) | **-$7,383** | $423 | -$2,694 | -5.1% | $0 | 0.0% (Cut) |

### 3.5 Lab 1.2 Deterministic Stress Test: Impact of a -20% Revenue Shock

To test operating leverage and debt-service fragility for **Lab 1.2** (*Would You Lend To or Own This Business?*), we apply a uniform **-20% revenue shock**, holding variable costs strictly proportional to revenue (`0.80x`) and holding short-run fixed operating costs (`SG&A`, `R&D`, occupancy, fixed fleet/staff, D&A) constant. **All-In Interest** includes gross interest expense + capitalized interest (`XOM $1,534M`, `INTC $1,200M`) + imputed operating-lease interest (`PV × discount rate`), with All-In Coverage calculated as `(EBIT + imputed lease interest) / All-In Interest`.

| Ticker | Base Rev → -20% ($M) | Variable / Fixed Split ($M) | Base EBIT → Stressed EBIT ($M) | EBIT Change | Op Margin: Base → Stress | DOL | Gross Int. Cov.: Base → Stress | All-In Int. ($M) | All-In Cov.: Base → Stress | Stress Verdict |
| :---: | :---: | :---: | :---: | ---: | :---: | ---: | :---: | ---: | :---: | :--- |
| **PG** | $87,032 → $69,626 | $43,362 / $23,922 | $19,748 → **$11,014** | -44.2% | 22.7% → 15.8% | 2.21x | 22.52x → 12.56x | $926.7 | **21.36x → 11.94x** | Resilient Cash Cow |
| **MSFT** | $331,839 → $265,471 | $106,374 / $70,228 | $155,237 → **$110,144** | -29.0% | 46.8% → 41.5% | 1.45x | 50.88x → 36.10x | $3,862.2 | **40.40x → 28.73x** | Fortress Margin |
| **NVDA** | $215,938 → $172,750 | $62,475 / $23,076 | $130,387 → **$99,694** | -23.5% | 60.4% → 57.7% | 1.18x | 503.42x → 384.92x | $387.9 | **336.42x → 257.31x** | Fortress Margin |
| **LLY** | $65,179 → $52,143 | $11,052 / $27,825 | $26,302 → **$15,477** | -41.2% | 40.4% → 29.7% | 2.06x | 29.39x → 17.29x | $959.0 | **27.49x → 16.20x** | Resilient (High Fixed R&D) |
| **COST** | $303,154 → $242,523 | $264,279 / $27,190 | $11,685 → **$3,910** | -66.5% | 3.9% → 1.6% | 3.33x | 80.59x → 26.97x | $228.4 | **51.53x → 17.48x** | Thin Margin / Safe Debt |
| **CMG** | $11,925.6 → $9,540.5 | $5,900.7 / $4,089.1 | $1,935.8 → **$730.8** | -62.2% | 16.2% → 7.7% | 3.11x | N/A (`$0` debt) | $278.1 | **7.96x → 3.63x** | Lease Coverage Compresses |
| **NKE** | $46,398 → $37,118 | $26,487 / $16,114 | $3,797 → **-$185** | -104.9% | 8.2% → -0.5% | 5.24x | 11.76x → -0.57x | $434.3 | **9.00x → -0.17x** | **BREAKS NEGATIVE** |
| **XOM** | $323,905 → $259,124 | $209,415 / $80,952 | $33,538 → **$10,640** | -68.3% | 10.3% → 4.1% | 3.41x | 55.62x → 17.65x | $2,458.2 | **13.77x → 4.46x** | Resilient (Cap-Int Trap) |
| **DAL** | $63,364 → $50,691 | $24,542 / $33,000 | $5,822 → **-$1,942** | -133.4% | 9.2% → -3.8% | 6.67x | 6.85x → -2.29x | $1,109.4 | **5.48x → -1.52x** | **SEVERE BREAK (-133%)** |
| **INTC** | $52,853 → $42,282 | $34,478 / $20,589 | -$2,214 → **-$5,889** | -166.0% | -4.2% → -13.9% | NM (Neg EBIT) | -2.03x → -5.40x | $2,309.4 | **-0.95x → -2.54x** | **DEEP OPERATING LOSS** |

> *Cost-split notes: `PG`, `MSFT`, `NVDA`, `LLY`, `COST`, `NKE`, `INTC` treat COGS/Merchandise Costs as variable and SG&A/R&D/special opex as fixed (for `INTC`, holding `$10,757M` fab depreciation inside COGS fixed deepens stressed EBIT to **`-$8,040.4M`**; excluding `$2,191M` restructuring puts base EBIT at `-$23M` and stressed EBIT at `-$3,698.0M`). `CMG` treats food/packaging + 50% labor + 50% other restaurant opex as variable and occupancy + G&A + D&A + 50% labor/other as fixed. `XOM` treats crude purchases + excise/other taxes as variable and production/mfg + SG&A + D&D + exploration + pension as fixed. `DAL` treats fuel + ancillary/refinery + commissions + passenger service + profit sharing + 50% landing/regional as variable and salaries + contracted + D&A + maintenance + aircraft rent + other + 50% landing/regional as fixed.*

---

## 4. Audited Company Dossiers & Class 1 Lab Trap Cards

Every dossier below provides (1) verified 3-year Income Statement & Cash Flow + 2-year Balance Sheet extracts (`$ millions`), (2) audited cross-statement linkages and edge-case checks, and (3) **3 concrete Filing Trap Cards** mapped directly to **Lab 1.1** (*Follow the Cash*) and **Lab 1.2** (*First-Pass Stock Screen*), strictly distinguishing **Beginner Concept/Math Errors** (which block Lab completion) from **Defensible Investor Opinion Boundaries** (where reasonable investors legitimately disagree).

### 4.1 Archetype 1 — Mature Cash-Cow

#### 4.1.1 Procter & Gamble (`PG`) — Starter Anchor #3
- **Filing**: The Procter & Gamble Company (`0000080424`), Audited FY2026 Form 10-K (FY Ended `2026-06-30`, Filed `2026-08-04`, Acc `0000080424-26-000103`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/80424/000008042426000103/pg-20260630.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2024 | FY2025 | FY2026 |
| :--- | ---: | ---: | ---: |
| Revenue | $84,039 | $84,284 | $87,032 |
| R&D Expense (IS/Note) | $2,000 | $2,100 | $2,100 |
| Operating Income (EBIT) | $18,545 | $20,451 | $19,748 |
| Operating Margin | 22.1% | 24.3% | 22.7% |
| Interest Expense (Reported IS) | $925 | $907 | $877 |
| Pre-Tax Income | $18,761 | $20,167 | $20,377 |
| Income Tax Expense | $3,787 | $4,102 | $4,233 |
| Net Income (Consolidated) | $14,974 | $16,065 | $16,144 |
| Net Income (Attributable to Parent) | $14,879 | $15,974 | $16,046 |
| Depreciation & Amortization (CF) | $2,896 | $2,847 | $3,160 |
| Stock-Based Compensation (CF/Note) | $562 | $476 | $524 |
| Operating Cash Flow (OCF) | $19,846 | $17,817 | $19,556 |
| Capital Expenditures (CapEx) | $3,322 | $3,773 | $4,409 |
| Free Cash Flow (OCF - CapEx) | $16,524 | $14,044 | $15,147 |
| Dividends Paid | $9,312 | $9,872 | $10,232 |
| Share Repurchases (Buybacks) | $5,006 | $6,500 | $5,028 |
| Ending Cash & Restricted Cash (CF) | $9,482 | $9,556 | $9,942 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2025 | FY2026 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $9,556 | $9,942 |
| Short-Term Marketable Investments | $0 | $0 |
| Accounts Receivable, net | $6,185 | $6,056 |
| Inventories | $7,551 | $8,170 |
| **Total Current Assets** | $25,392 | $26,208 |
| Property, Plant & Equipment, net | $23,897 | $25,360 |
| Operating Lease ROU Assets | $925 | $846 |
| Goodwill + Intangibles, net | $63,560 | $62,720 |
| **Total Assets** | $125,231 | $126,521 |
| Accounts Payable | $15,227 | $16,306 |
| Short-Term / Current Debt | $9,513 | $11,296 |
| **Total Current Liabilities** | $36,058 | $38,694 |
| Long-Term Debt (Reported BS) | $24,995 | $22,842 |
| Operating Lease Liab. (Curr + LT) | $956 | $887 |
| **Total Liabilities** | $72,946 | $72,210 |
| Retained Earnings (Deficit) | $129,973 | $135,852 |
| Noncontrolling Interest (NCI) | $272 | $230 |
| **Total Book Equity (incl. NCI)** | $52,284 | $54,311 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($126,521M) == Liabilities ($72,210M) + Equity ($54,311M)` (`$0` diff); `IS Consolidated Net Income ($16,144M) == CF Top Line ($16,144M)` (attributable to PG `$16,046M` + NCI `$98M`); `CF Ending Cash ($9,942M) == BS Cash ($9,942M)` (`$0` restricted cash).
- **Cash Conversion & Payout**: OCF (`$19,556M`, `121.1%` of NI) adds back `$3,160M` D&A and modest `$524M` SBC (`3.46%` of FCF). After `$4,409M` CapEx, FCF is `$15,147M`. PG returned `$15,260M` (`$10,232M` dividends + `$5,028M` buybacks = **`100.7%` of FCF**), keeping Retained Earnings growing (`$129,973M → $135,852M`) while cumulative Treasury Stock stands at **`-$143,008M`** (`R6.htm`).
- **Debt, Leases & Edge-Case Audit**: Headline debt is `$34,138M` (`$11,296M` ST + `$22,842M` LT). Operating lease liabilities (`$887M`: `$246M` current inside `Accrued & other liabilities` + `$641M` inside `Other noncurrent liabilities`, `R13.htm` / `R93.htm`) are small, moving ROIC only from `19.93% → 19.71%`. Negative NCWC (`-$10,886M`, `-12.5%` rev) creates a low Current Ratio (`0.68x`) that reflects supplier bargaining power (`$16,306M` AP), not insolvency. Zero beginner-breaking edge cases.

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2): "Low Current Ratio (`0.68x`) Means Liquidity Distress"**
  - *(a) Filing Location*: Consolidated Balance Sheets (`R6.htm`) — Current Assets `$26,208M` vs. Current Liabilities `$38,694M` (incl. `$16,306M` AP & `$11,296M` commercial paper/current debt).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Treating `Current Ratio < 1.0x` as an automatic solvency red flag without inspecting working-capital structure (`NCWC = -$10,886M`) or cash-flow coverage (`OCF $19,556M`, `Interest Coverage 22.52x`).
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_accounting_ratios` confirms `Current Ratio = 0.68x` (`Quick = 0.41x`), yet `Debt/EBITDA = 1.53x`, `Interest Coverage = 22.52x` (`11.94x` all-in even after a `-20%` revenue drop), and `NCWC = -12.5%` of revenue — proving PG's low current ratio is a supplier-funded float + commercial paper optimization.
  - *(d) Defensible Investor Opinion Boundary*: Whether rolling `$11,296M` of short-term debt to fund `100.7%` FCF payout is disciplined capital allocation or leaves too little buffer if credit markets freeze.
- **Trap 2 (Lab 1.1 & 1.2): "Half of PG's Balance Sheet Is Goodwill & Trademarks (`$62.7B`)"**
  - *(a) Filing Location*: Consolidated Balance Sheets (`R6.htm`) — `Goodwill $41,276M` + `Trademarks and other intangible assets, net $21,444M` = `$62,720M` (`49.6%` of `$126,521M` Total Assets); FY2024 `Intangible impairment $1,341M` (`R3.htm`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Treating Goodwill + Trademarks as liquid tangible collateral (overstating liquidation recovery) OR stripping them out of Invested Capital without recognizing historical acquisition cost (artificially inflating ROIC to `> 100%`).
  - *(c) Deterministic `core/finance/` Verification Truth*: Including Goodwill/Intangibles in Invested Capital (`$79,394M` Basis B) yields `19.71%` after-tax ROIC (`Capital Turnover = 1.10x`). In FY2024, PG took a `$1,341M` non-cash Gillette intangible impairment (added back on CF, leaving OCF `$19,846M` untouched).
  - *(d) Defensible Investor Opinion Boundary*: Whether evaluating PG's *incremental* organic returns (ex-legacy Gillette goodwill) vs. *all-in* stewardship returns (including acquisition prices paid) better predicts future value creation.
- **Trap 3 (Lab 1.1): "`100.7%` FCF Payout & `-$143.0B` Treasury Stock"**
  - *(a) Filing Location*: Consolidated Statements of Cash Flows (`R10.htm`) & Balance Sheets (`R6.htm`) — Dividends `$10,232M` + Treasury stock purchases `$5,028M` = `$15,260M` vs. FCF `$15,147M`; cumulative Treasury Stock `-$143,008M`.
  - *(b) Beginner Concept/Math Error (blocks completion)*: Assuming `-$143.0B` Treasury Stock is a loss or liability, or concluding `ROE = 29.73%` solely reflects operating superiority rather than decades of equity-shrinking buybacks.
  - *(c) Deterministic `core/finance/` Verification Truth*: Book Equity remains cleanly positive (`$54,311M`) because Retained Earnings (`$135,852M`) plus Paid-In Capital offset Treasury Stock, while `ROIC = 19.71%` strips out buyback leverage to isolate underlying business returns.
  - *(d) Defensible Investor Opinion Boundary*: Whether paying out `~100%` of FCF is optimal for a `3%`-growth mature staple or under-invests in organic brand/R&D expansion (`$2.1B` R&D = `2.4%` of sales).

---

#### 4.1.2 Microsoft (`MSFT`) — Starter Anchor #4
- **Filing**: Microsoft Corporation (`0000789019`), Audited FY2026 Form 10-K (FY Ended `2026-06-30`, Filed `2026-07-29`, Acc `0001193125-26-323660`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/789019/000119312526323660/msft-20260630.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2024 | FY2025 | FY2026 |
| :--- | ---: | ---: | ---: |
| Revenue | $245,122 | $281,724 | $331,839 |
| R&D Expense (IS/Note) | $29,510 | $32,488 | $35,562 |
| Operating Income (EBIT) | $109,433 | $128,528 | $155,237 |
| Operating Margin | 44.6% | 45.6% | 46.8% |
| Interest Expense (Reported IS) | $2,935 | $2,385 | $3,051 |
| Pre-Tax Income | $107,787 | $123,627 | $165,934 |
| Income Tax Expense | $19,651 | $21,795 | $32,185 |
| Net Income (Consolidated) | $88,136 | $101,832 | $133,749 |
| Net Income (Attributable to Parent) | $88,136 | $101,832 | $133,749 |
| Depreciation & Amortization (CF) | $20,958 | $29,433 | $38,534 |
| Stock-Based Compensation (CF/Note) | $10,734 | $11,974 | $12,405 |
| Operating Cash Flow (OCF) | $118,548 | $136,162 | $182,935 |
| Capital Expenditures (CapEx) | $44,477 | $64,551 | $115,948 |
| Free Cash Flow (OCF - CapEx) | $74,071 | $71,611 | $66,987 |
| Dividends Paid | $21,771 | $24,082 | $26,445 |
| Share Repurchases (Buybacks) | $17,254 | $18,420 | $22,271 |
| Ending Cash & Restricted Cash (CF) | $18,315 | $30,242 | $20,935 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2025 | FY2026 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $30,242 | $20,935 |
| Short-Term Marketable Investments | $64,323 | $55,908 |
| Accounts Receivable, net | $69,905 | $80,876 |
| Inventories | $938 | $1,397 |
| **Total Current Assets** | $191,131 | $207,710 |
| Property, Plant & Equipment, net | $204,966 | $313,076 |
| Operating Lease ROU Assets | $24,823 | $24,177 |
| Goodwill + Intangibles, net | $142,113 | $138,260 |
| **Total Assets** | $619,003 | $758,376 |
| Accounts Payable | $27,724 | $42,416 |
| Short-Term / Current Debt | $2,999 | $9,227 |
| **Total Current Liabilities** | $141,218 | $168,825 |
| Long-Term Debt (Reported BS) | $40,152 | $31,067 |
| Operating Lease Liab. (Curr + LT) | $22,861 | $21,925 |
| Finance Lease Liab. (Total, Footnote) | $46,172 | $66,594 |
| **Total Liabilities** | $275,524 | $315,989 |
| Retained Earnings (Deficit) | $237,731 | $328,265 |
| **Total Book Equity (incl. NCI)** | $343,479 | $442,387 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($758,376M) == Liabilities ($315,989M) + Equity ($442,387M)` (`$0` diff); `IS Net Income ($133,749M) == CF Top Line ($133,749M)`; `CF Ending Cash ($20,935M) == BS Cash ($20,935M)` (plus `$55,908M` Short-Term Investments = `$76,843M` total liquidity).
- **AI CapEx Surge & Cash Divergence**: OCF (`$182,935M`, `136.8%` of NI) adds back `$38,534M` D&A and `$12,405M` SBC, while subtracting **`$11,047M`** of non-cash gains on investments and derivatives (`R6.htm`). However, **CapEx nearly tripled in two years** (`$44,477M → $64,551M → $115,948M`), compressing Headline FCF to `$66,987M` (`50.1%` of NI) and SBC-Adjusted FCF to `$54,582M` (`SBC = 18.52%` of FCF). Dividends (`$26,445M`) + buybacks (`$22,271M`) = `$48,716M` (`72.7%` of FCF).
- **Debt & Massive Hidden Lease Complex**: Headline debt is only `$40,294M` (`$9,227M` ST + `$31,067M` LT), making MSFT look `$36.5B` net-cash. Note 14 (`R92.htm`) reveals **`$66,594M` of Finance Lease Liabilities** (`$4,290M` inside `Other current liabilities` + `$62,304M` inside `Other long-term liabilities`) plus `$21,925M` of Operating Lease Liabilities (`$5,393M` inside `Other current` + `$16,532M` LT line) — flipping MSFT to **`$128,813M` Full Economic Debt (`+$51,970M` Net Debt)**! Plus **`$329.1B` of uncommenced datacenter leases** (`R89.htm`).

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2 — Showstopper): "MSFT Is `$36.5B` Net Cash — Actually `$52.0B` Net Debt!"**
  - *(a) Filing Location*: Balance Sheets (`R4.htm`) vs. Note 14 Leases (`R92.htm`) & Lease Narrative (`R89.htm`): Finance lease liabilities of `$4,290M` (Other current) + `$62,304M` (Other LT) = `$66,594M`, plus `$21,925M` operating leases, PLUS **`$329.1B` not-yet-commenced leases**.
  - *(b) Beginner Concept/Math Error (blocks completion)*: Reading only `Current portion of long-term debt ($9,227M)` + `Long-term debt ($31,067M)` = `$40,294M`, subtracting `$76,843M` Cash & ST Investments, and declaring MSFT "`$36.5B` net cash" with `30.83%` ROIC and `0.21x` Debt/EBITDA.
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_accounting_ratios` on Basis B (`$128,813M` full economic debt) flips Net Debt by **`+$88.5B`** (`-$36.5B → +$52.0B`), expands Invested Capital from `$405.8B → $494.4B`, lowers after-tax ROIC from **`30.83% → 25.31%`**, and triples `Debt/EBITDA` (`0.21x → 0.66x`) — *before* any portion of the `$329.1B` uncommenced datacenter pipeline commences.
  - *(d) Defensible Investor Opinion Boundary*: Whether MSFT's `$329.1B` signed AI datacenter lease pipeline represents high-return pre-sold Azure backlog or a multi-decade fixed-obligation overhang if AI monetization slows.
- **Trap 2 (Lab 1.1): "Net Income Jumped `+$31.9B`, Yet FCF Is Half of Net Income (`50.1%`)"**
  - *(a) Filing Location*: Income Statements (`R2.htm`), Cash Flows (`R6.htm`), and Other Income Note (`R48.htm`): `Other income, net = +$10,697M` (driven by `$11,047M` non-cash investment/derivative gains, masking `$3,051M` gross interest expense of which `$2,547M` is finance-lease interest); CapEx = `$115,948M`.
  - *(b) Beginner Concept/Math Error (blocks completion)*: Taking `Net Income ($133,749M)` at face value as distributable cash profit, or missing that `$11.0B` of NI is unrealized investment/derivative markups while `$115.9B` cash went out the door for AI PP&E (making `PP&E $313.1B`, up `+$108.1B` in one year!).
  - *(c) Deterministic `core/finance/` Verification Truth*: Reconciling `OCF ($182,935M) - CapEx ($115,948M) = FCF ($66,987M)` and deducting `$12,405M` SBC leaves **`$54,582M` SBC-Adjusted FCF** (`40.8%` of Net Income). Meanwhile, `$72,965M` Short-Term Unearned Revenue creates `-$19,048M` negative NCWC float.
  - *(d) Defensible Investor Opinion Boundary*: What fraction of MSFT's `$115.9B` FY26 CapEx is *growth* CapEx (high-ROIC Azure AI clusters) vs. rapid-depreciation *maintenance* CapEx (GPU replacement cycles).
- **Trap 3 (Lab 1.2): "R&D Expensing Understates Both Operating Margin and Capital Base"**
  - *(a) Filing Location*: Income Statements (`R2.htm`) & multi-year XBRL R&D history: FY26 R&D `$35,562M` (up from `$20,716M` in FY21).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Treating `$35.6B` of software/AI R&D as pure current-year expense instead of a multi-year amortizable asset.
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_rd_capitalization` (5-yr life) computes `$26,884.2M` amortization and **`$95,038.8M` Research Asset**, lifting EBIT by **`+$8,677.8M`** (`Op Margin 46.78% → 49.40%`) while expanding Invested Capital to `$589.4B` and moderating after-tax ROIC from `25.31% → 22.42%`.
  - *(d) Defensible Investor Opinion Boundary*: Whether a 5-year amortizable life is too long for fast-obsolescing foundation-model AI R&D or too short for durable enterprise OS/Office codebases.

---

### 4.2 Archetype 2 — R&D-Heavy Growth

#### 4.2.1 NVIDIA (`NVDA`) — R&D-Heavy Growth Showcase
- **Filing**: NVIDIA Corporation (`0001045810`), Audited FY2026 Form 10-K (FY Ended `2026-01-25`, Filed `2026-02-25`, Acc `0001045810-26-000021`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000021/nvda-20260125.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2024 | FY2025 | FY2026 |
| :--- | ---: | ---: | ---: |
| Revenue | $60,922 | $130,497 | $215,938 |
| R&D Expense (IS/Note) | $8,675 | $12,914 | $18,497 |
| Operating Income (EBIT) | $32,972 | $81,453 | $130,387 |
| Operating Margin | 54.1% | 62.4% | 60.4% |
| Interest Expense (Reported IS) | $257 | $247 | $259 |
| Pre-Tax Income | $33,818 | $84,026 | $141,450 |
| Income Tax Expense | $4,058 | $11,146 | $21,383 |
| Net Income (Consolidated) | $29,760 | $72,880 | $120,067 |
| Net Income (Attributable to Parent) | $29,760 | $72,880 | $120,067 |
| Depreciation & Amortization (CF) | $1,508 | $1,864 | $2,843 |
| Stock-Based Compensation (CF/Note) | $3,549 | $4,737 | $6,386 |
| Operating Cash Flow (OCF) | $28,090 | $64,089 | $102,718 |
| Capital Expenditures (CapEx) | $1,069 | $3,236 | $6,042 |
| Free Cash Flow (OCF - CapEx) | $27,021 | $60,853 | $96,676 |
| Dividends Paid | $395 | $834 | $974 |
| Share Repurchases (Buybacks) | $9,533 | $33,706 | $40,086 |
| Ending Cash & Restricted Cash (CF) | $7,280 | $8,589 | $10,605 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2025 | FY2026 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $8,589 | $10,605 |
| Short-Term Marketable Investments | $34,621 | $51,951 |
| Accounts Receivable, net | $23,065 | $38,466 |
| Inventories | $10,080 | $21,403 |
| **Total Current Assets** | $80,126 | $125,605 |
| Property, Plant & Equipment, net | $6,283 | $10,383 |
| Operating Lease ROU Assets | $1,793 | $2,867 |
| Goodwill + Intangibles, net | $5,995 | $24,138 |
| **Total Assets** | $111,601 | $206,803 |
| Accounts Payable | $6,310 | $9,812 |
| Short-Term / Current Debt | $0 | $999 |
| **Total Current Liabilities** | $18,047 | $32,163 |
| Long-Term Debt (Reported BS) | $8,463 | $7,469 |
| Operating Lease Liab. (Curr + LT) | $1,793 | $2,944 |
| **Total Liabilities** | $32,274 | $49,510 |
| Retained Earnings (Deficit) | $68,038 | $146,973 |
| **Total Book Equity (incl. NCI)** | $79,327 | $157,293 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($206,803M) == Liabilities ($49,510M) + Equity ($157,293M)` (`$0` diff); `IS Net Income ($120,067M) == CF Top Line ($120,067M)`; `CF Ending Cash ($10,605M) == BS Cash ($10,605M)` (plus `$51,951M` Marketable Securities = `$62,556M` cash & ST inv).
- **Hyper-Growth Working-Capital & Non-Cash Gain Divergence**: Despite `60.38%` operating margin, **OCF (`$102,718M`) trailed Net Income (`$120,067M`) by `-$17,349M`** (`OCF/NI = 85.6%`) due to three exact cash-flow drags (`R9.htm`): (1) `-$8,918M` non-cash gains on non-marketable & public equity investments; (2) `-$15,399M` Accounts Receivable expansion (`$23.1B → $38.5B`); and (3) `-$11,324M` Inventory doubling (`$10.1B → $21.4B`), driving `NCWC` to **`+$32,257M` (`+14.9%` rev)**.
- **Capital Deployment, RSU Taxes & Leases**: Low CapEx (`$6,042M`, fabless model) produced `$96,676M` Headline FCF (`$90,290M` SBC-adjusted). Beyond `$40,086M` buybacks, NVDA spent **`$7,948M` cash on RSU employee tax withholdings** (Financing CF — larger than `$6,386M` GAAP SBC!), `$13,000M` cash on `Groq, Inc.`, and `$17,502M` purchasing non-marketable equity securities (`R9.htm`). Debt is minimal (`$8,468M` bonds + `$2,944M` op leases vs. `$62.6B` cash), but **`$22.7B` of uncommenced leases** sit off-balance-sheet (`R87.htm`).

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.1 — Showstopper): "Why Is OCF `$17.3B` *Below* Net Income (`85.6%`) at a Fabless Giant?"**
  - *(a) Filing Location*: Consolidated Statements of Cash Flows (`R9.htm`) & Balance Sheets (`R5.htm`) — `Gains on equity securities -$8,918M`, `Accounts receivable -$15,399M`, `Inventories -$11,324M`.
  - *(b) Beginner Concept/Math Error (blocks completion)*: Assuming high GAAP margins (`60.4%`) guarantee `OCF > Net Income`, or blaming "fraudulent earnings" without distinguishing non-cash equity markups from normal hyper-growth working-capital absorption.
  - *(c) Deterministic `core/finance/` Verification Truth*: Deterministic reconciliation shows `NI ($120,067M) + D&A ($2,843M) + SBC ($6,386M) - Non-cash equity gains ($8,918M) - AR build ($15,399M) - Inv build ($11,324M) + AP/other (+$9,063M) = OCF ($102,718M)`. Even with `+$32.3B` NCWC, fabless CapEx (`$6.0B`) preserves `$96.7B` FCF.
  - *(d) Defensible Investor Opinion Boundary*: Whether doubling inventories (`$10.1B → $21.4B`) and `$38.5B` AR represent healthy Blackwell/Rubin ramp demand or emerging channel/customer-concentration risk.
- **Trap 2 (Lab 1.1): "Real Cash Cost of Employee Stock Compensation (`$7.95B` RSU Tax Outflow)"**
  - *(a) Filing Location*: Consolidated Statements of Cash Flows (`R9.htm`) — Operating section adds back `Stock-based compensation +$6,386M`, while Financing section pays `Tax payments related to RSUs -$7,948M`.
  - *(b) Beginner Concept/Math Error (blocks completion)*: Accepting OCF (`$102.7B`) as free of employee-equity cash costs when GAAP classifies net-share-settlement tax withholding in *Financing* rather than *Operating* Cash Flow.
  - *(c) Deterministic `core/finance/` Verification Truth*: Deducting GAAP SBC (`$6,386M`, `6.61%` of FCF) cuts FCF to `$90,290M`; deducting actual cash RSU tax outflows (`$7,948M`, `8.22%` of FCF) reduces cash available to shareholders to `$88,728M` — before considering `$40.1B` of share buybacks.
  - *(d) Defensible Investor Opinion Boundary*: Whether investors should penalize FCF by GAAP grant-date SBC (`$6.4B`), actual RSU cash tax settlement (`$7.95B`), or full share-count dilution in a Class 5 DCF.
- **Trap 3 (Lab 1.2): "R&D Capitalization Resets Triple-Digit ROIC + `$22.7B` Uncommenced Leases"**
  - *(a) Filing Location*: Income Statements (`R3.htm`), XBRL R&D history (`$3.9B → $18.5B`), and Note 14 Leases (`R86.htm`/`R87.htm`: `$2,944M` PV on BS vs. `$22,700M` undiscounted not yet commenced).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Extrapolating `104.3%` unadjusted ROIC forever without capitalizing R&D or noticing `$22.7B` of off-balance-sheet cloud/datacenter lease commitments.
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_rd_capitalization` (5-yr life) lifts EBIT by **`+$10,873.0M`** (`Op Margin 60.38% → 65.42%`) and creates a **`$38,022.4M` Research Asset**, pulling after-tax ROIC down from **`104.27% → 83.17%`**. Meanwhile, `$22.7B` of uncommenced leases dwarfs `$8.5B` stated bond debt (`2.68x`), though `$62.6B` cash still covers both.
  - *(d) Defensible Investor Opinion Boundary*: Whether `83%` R&D-adjusted ROIC is sustainable via CUDA/networking lock-in or will mean-revert sharply as hyperscalers build custom ASICs.

---

#### 4.2.2 Eli Lilly (`LLY`) — Pharma 10-Yr R&D & Diversification Star
- **Filing**: Eli Lilly and Company (`0000059478`), Audited FY2025 Form 10-K (FY Ended `2025-12-31`, Filed `2026-02-12`, Acc `0000059478-26-000013`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/59478/000005947826000013/lly-20251231.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2023 | FY2024 | FY2025 |
| :--- | ---: | ---: | ---: |
| Revenue | $34,124 | $45,043 | $65,179 |
| R&D Expense (IS/Note) | $9,313 | $10,991 | $13,337 |
| Operating Income (EBIT) | $6,457 | $12,899 | $26,302 |
| Operating Margin | 18.9% | 28.6% | 40.4% |
| Interest Expense (Reported IS) | $486 | $781 | $895 |
| Pre-Tax Income | $6,554 | $12,680 | $25,731 |
| Income Tax Expense | $1,314 | $2,090 | $5,091 |
| Net Income (Consolidated) | $5,240 | $10,590 | $20,640 |
| Net Income (Attributable to Parent) | $5,240 | $10,590 | $20,640 |
| Depreciation & Amortization (CF) | $1,527 | $1,767 | $1,997 |
| Stock-Based Compensation (CF/Note) | $629 | $646 | $626 |
| Operating Cash Flow (OCF) | $4,240 | $8,818 | $16,813 |
| Capital Expenditures (CapEx) | $3,448 | $5,058 | $7,841 |
| Free Cash Flow (OCF - CapEx) | $792 | $3,760 | $8,972 |
| Dividends Paid | $4,069 | $4,680 | $5,384 |
| Share Repurchases (Buybacks) | $750 | $2,500 | $4,108 |
| Ending Cash & Restricted Cash (CF) | $2,819 | $3,268 | $7,268 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2024 | FY2025 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $3,268 | $7,268 |
| Short-Term Marketable Investments | $0 | $0 |
| Accounts Receivable, net | $11,006 | $17,760 |
| Inventories | $7,589 | $13,744 |
| **Total Current Assets** | $32,740 | $55,629 |
| Property, Plant & Equipment, net | $17,102 | $24,675 |
| Operating Lease ROU Assets | $1,050 | $1,260 |
| Goodwill + Intangibles, net | $11,936 | $12,419 |
| **Total Assets** | $78,715 | $112,476 |
| Accounts Payable | $3,229 | $5,379 |
| Short-Term / Current Debt | $5,117 | $1,635 |
| **Total Current Liabilities** | $28,376 | $35,228 |
| Long-Term Debt (Reported BS) | $28,527 | $40,868 |
| Operating Lease Liab. (Curr + LT) | $1,147 | $1,362 |
| **Total Liabilities** | $64,443 | $85,941 |
| Retained Earnings (Deficit) | $13,545 | $24,470 |
| **Total Book Equity (incl. NCI)** | $14,272 | $26,535 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($112,476M) == Liabilities ($85,941M) + Equity ($26,535M)` (`$0` diff); `IS Net Income ($20,640M) == CF Top Line ($20,640M)`; `CF Ending Cash ($7,268M) == BS Cash ($7,268M)`.
- **GLP-1 Working-Capital Soak & Debt-Funded Payout**: OCF (`$16,813M`) lagged Net Income (`$20,640M`) by **`-$3,827M`** (`OCF/NI = 81.5%`) as GLP-1 volume growth absorbed `-$7,000M` Receivables (`$17.8B`), `-$4,671M` Inventories (`$13.7B`), and `-$6,609M` Prepaid/other assets (partially offset by `+$10,187M` AP/other liabilities, driven by **`$17,382M` Sales Rebates & Discounts accrual** on the BS, `R5.htm`). With `$7,841M` manufacturing CapEx (+ `$3,008M` cash for Acquired IPR&D), Headline FCF (`$8,972M`) fell below total shareholder payout (`$9,492M` = `$5,384M` div + `$4,108M` buybacks, **`105.8%` of FCF**), bridged by **`$13,250M` of new long-term bonds** (`$6,500M` Feb 2025 + `$6,750M` Aug 2025, `R20.htm`).
- **Hidden Gross Interest & Pharma R&D Asset**: The Income Statement buries interest inside `Other—net ($571M)` (`R3.htm`); Note 11 (`R75.htm`) reveals `$895M` gross borrowing interest (`$633M` cash paid). Leases (`$1,362M`, `4.70%`, 8 yr) are immaterial and omit a maturity table (`R71.htm`).

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2 — Showstopper): "10-Year Pharma R&D Asset (`$48.2B`) Is `1.81x` Stated Book Equity"**
  - *(a) Filing Location*: Consolidated Statements of Operations (`R3.htm`, R&D `$13,337M` = `20.5%` rev + Acquired IPR&D `$2,910M`) & 10-year audited XBRL R&D history (`$4,796M` in FY15 → `$13,337M` in FY25).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Quoting `ROE = 77.78%` and `ROIC = 33.42%` as if Lilly's drug pipeline sits on the balance sheet, or failing to adjust for a 10-year pharma development cycle.
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_rd_capitalization` (10-yr pharma life) generates a **`$48,163.1M` Research Asset** (`1.81x` stated `$26,535M` Book Equity!), lifts EBIT by **`+$6,711.9M`** (`Op Margin 40.35% → 50.65%`), and lowers after-tax ROIC from **`33.42% → 23.79%`** (`26.62%` on a 5-yr life).
  - *(d) Defensible Investor Opinion Boundary*: Whether Acquired IPR&D (`$2,910M` FY25, `$3,280M` FY24, `$3,800M` FY23) is recurring "R&D via M&A" that should be capitalized alongside organic R&D or treated as volatile one-off deal charges.
- **Trap 2 (Lab 1.1): "Gross-to-Net Sales Rebates (`$17.4B`) & Why FCF Covers Only `43.5%` of Net Income"**
  - *(a) Filing Location*: Balance Sheets (`R5.htm`: `Sales rebates and discounts $17,382M` current liability, up `+$5,843M` YoY) & Cash Flows (`R9.htm`: OCF `$16,813M`, CapEx `$7,841M`, Acquired IPR&D `$3,008M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Assuming `NI $20.6B` funds Lilly's `$9.5B` dividends/buybacks and `$7.8B` manufacturing expansion organically, missing the `$13.25B` FY25 bond issuance.
  - *(c) Deterministic `core/finance/` Verification Truth*: `NCWC = +$14,990M` (`+23.0%` of revenue) soaked cash during rapid GLP-1 scaling, cutting FCF to `$8,972M` (`105.8%` payout ratio) and pushing Total Debt from `$33.6B → $42.5B` (`$43.9B` Basis B).
  - *(d) Defensible Investor Opinion Boundary*: Whether Lilly's multi-billion-dollar GLP-1 factory CapEx (`$7.8B`) is a temporary buildout that will unleash massive FCF by 2028 or a permanent capital-intensity shift.
- **Trap 3 (Lab 1.2): "Where Did Interest Expense Go? Hidden Inside `Other—Net`"**
  - *(a) Filing Location*: Income Statement (`R3.htm`: no standalone Interest Expense line; only `Other—net -$571M`) vs. Note 11 Borrowings (`R75.htm`: `Interest expense on borrowings $895M`, `Cash payments for interest $633M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Entering `$0` interest expense (or netting interest income to `$571M`) into Interest Coverage and overstating lender cushion.
  - *(c) Deterministic `core/finance/` Verification Truth*: Using verified gross borrowing interest (`$895M`) yields `29.39x` gross coverage (`27.49x` all-in incl. `$64.0M` imputed lease interest), compressing to `16.20x` under a `-20%` revenue shock — still highly creditworthy, but accurately anchored to real debt service.
  - *(d) Defensible Investor Opinion Boundary*: Whether `1.55x` Debt/EBITDA (`$43.9B` debt) is conservative given patent-cliff concentration risk in GLP-1s (tirzepatide) a decade out.

---

### 4.3 Archetype 3 — Inventory / Lease-Heavy Operator

#### 4.3.1 Costco Wholesale (`COST`) — Starter Anchor #1
- **Filing**: Costco Wholesale Corporation (`0000909832`), Audited FY2026 Form 10-K (FY Ended `2026-08-30`, Filed `2026-10-07`, Acc `0000909832-26-000093`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/909832/000090983226000093/cost-20260830.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2024 | FY2025 | FY2026 |
| :--- | ---: | ---: | ---: |
| Revenue | $254,453 | $275,235 | $303,154 |
| Operating Income (EBIT) | $9,285 | $10,383 | $11,685 |
| Operating Margin | 3.6% | 3.8% | 3.9% |
| Interest Expense (Reported IS) | $169 | $154 | $145 |
| Pre-Tax Income | $9,740 | $10,818 | $12,251 |
| Income Tax Expense | $2,373 | $2,719 | $3,025 |
| Net Income (Consolidated) | $7,367 | $8,099 | $9,226 |
| Net Income (Attributable to Parent) | $7,367 | $8,099 | $9,226 |
| Depreciation & Amortization (CF) | $2,237 | $2,426 | $2,674 |
| Stock-Based Compensation (CF/Note) | $818 | $860 | $924 |
| Operating Cash Flow (OCF) | $11,339 | $13,335 | $15,817 |
| Capital Expenditures (CapEx) | $4,710 | $5,498 | $6,435 |
| Free Cash Flow (OCF - CapEx) | $6,629 | $7,837 | $9,382 |
| Dividends Paid | $9,041 | $2,183 | $2,458 |
| Share Repurchases (Buybacks) | $700 | $903 | $848 |
| Ending Cash & Restricted Cash (CF) | $9,906 | $14,161 | $20,207 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2025 | FY2026 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $14,161 | $20,207 |
| Short-Term Marketable Investments | $1,123 | $1,094 |
| Accounts Receivable, net | $3,203 | $3,959 |
| Inventories | $18,116 | $19,324 |
| **Total Current Assets** | $38,380 | $46,582 |
| Property, Plant & Equipment, net | $31,909 | $35,633 |
| Operating Lease ROU Assets | $2,725 | $2,697 |
| Goodwill + Intangibles, net | $0 | $0 |
| **Total Assets** | $77,099 | $89,045 |
| Accounts Payable | $19,783 | $22,591 |
| Short-Term / Current Debt | $75 | $2,248 |
| **Total Current Liabilities** | $37,108 | $43,952 |
| Long-Term Debt (Reported BS) | $5,713 | $3,914 |
| Operating Lease Liab. (Curr + LT) | $2,668 | $2,606 |
| Finance Lease Liab. (Total, Footnote) | $1,479 | $1,413 |
| **Total Liabilities** | $47,935 | $53,242 |
| Retained Earnings (Deficit) | $22,650 | $28,591 |
| **Total Book Equity (incl. NCI)** | $29,164 | $35,803 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($89,045M) == Liabilities ($53,242M) + Equity ($35,803M)` (`$0` diff); `IS Net Income ($9,226M) == CF Top Line ($9,226M)`; `CF Ending Cash ($20,207M) == BS Cash ($20,207M)` (plus `$1,094M` ST Investments = `$21,301M` liquidity).
- **Negative Working-Capital Float & XBRL CF Sign Check**: OCF (`$15,817M`) was **`171.4%` of Net Income** (`$9,226M`) because **Accounts Payable (`$22,591M`) exceeds Inventories (`$19,324M`)**, supplemented by **`$3,006M` Deferred Membership Fees** (`NCWC = -$16,137M`, `-5.32%` rev). *(Filing detail verified in `R8.htm`: Costco's XBRL HTML displays AP change as `(2,755)` in parentheses, yet exact arithmetic `9,226 + 2,674 + 318 + 924 + 306 + 49 - 1,153 + 2,755 + 718 = $15,817M` confirms `+$2,755M` cash inflow matching the `+$2,808M` BS AP increase!)*
- **Debt, Hidden Finance Leases & Clean Payout**: Headline debt is `$6,162M` (`$2,248M` current + `$3,914M` LT). Note 6 (`R51.htm`) reveals `$2,606M` Operating Leases (`$2,414M` LT line + `$192M` Other current) AND **`$1,413M` Finance Leases** hidden inside `Other current ($94M)` & `Other LT ($1,319M)`, plus `$1,667M` uncommenced leases (`R54.htm`). Even on Basis B (`$10,181M` full econ debt), COST remains **`-$11,120M` net cash**.

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2 — Showstopper): "`3.85%` Operating Margin Looks Terrible — Until You See `12.28x` Capital Turnover!"**
  - *(a) Filing Location*: Income Statements (`R3.htm`: `Net sales $297,247M`, `Membership fees $5,907M`, `Operating income $11,685M`) & Balance Sheets (`R5.htm`: `NCWC -$16,137M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Screening out Costco in Lab 1.2 because its `3.85%` operating margin fails a naive ">10% margin" quality filter, without multiplying Margin × Capital Turnover (`ROIC = Margin × Turnover × (1 - t)`).
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_accounting_ratios` (Basis B) shows `3.85%` margin × **`12.28x` Capital Turnover** × `(1 - 24.69%)` = **`35.65%` After-Tax ROIC** (`42.59%` on Basis A) — higher than `MSFT` (`25.31%`), `LLY` (`33.42%`), and `PG` (`19.71%`)! Moreover, **`$5,907M` Membership Fees account for `50.6%` of total EBIT**.
  - *(d) Defensible Investor Opinion Boundary*: Whether Costco's extreme capital efficiency justifies a rich valuation multiple in Class 5 or leaves zero margin of safety if membership renewal rates dip.
- **Trap 2 (Lab 1.1): "Suppliers + Members Fund the Warehouse (`171.4%` OCF/NI) & Hidden Finance Leases"**
  - *(a) Filing Location*: Balance Sheets (`R5.htm`: `AP $22,591M > Inventories $19,324M`, `Deferred membership fees $3,006M`), Cash Flows (`R8.htm`), and Leases Note (`R51.htm`: `$1,413M` finance leases in Other curr/LT + `$1,667M` uncommenced).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Misreading `Current Ratio = 1.06x` / `Quick = 0.57x` as weak liquidity, or missing `$1,413M` of finance leases buried outside the debt lines (plus `$361M` RSU tax withholding in Financing CF alongside `$924M` SBC).
  - *(c) Deterministic `core/finance/` Verification Truth*: Moving from Headline Debt (`$6,162M`) to Full Economic Debt (`$10,181M`) trims after-tax ROIC from `42.59% → 35.65%` and raises `Debt/EBITDA` from `0.43x → 0.71x`, while negative NCWC (`-$16.1B`) structurally supplies free cash every time Costco opens a warehouse.
  - *(d) Defensible Investor Opinion Boundary*: How much of Costco's `$21.3B` cash hoard is truly "excess cash" available for special dividends (like FY24's `$9.0B` payout) versus working-capital cushion needed if sales shrink and AP unwinds.
- **Trap 3 (Lab 1.2 Stress Test): "High Operating Leverage (`-66.5%` EBIT Drop), Yet Fortress Credit (`17.5x` All-In Cov)"**
  - *(a) Filing Location*: Income Statements (`R3.htm`: `Merchandise costs $264,279M` vs. `SG&A $27,190M`, `Interest expense $145M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Concluding either that thin margins make Costco unlendable OR that Costco's earnings are immune to a recession.
  - *(c) Deterministic `core/finance/` Verification Truth*: A `-20%` revenue shock holding `$27.2B` warehouse SG&A fixed cuts EBIT **`-66.5%`** (`$11,685M → $3,910M`, margin `1.61%`, `DOL = 3.33x`), yet conservative leverage keeps gross coverage at **`26.97x`** and all-in lease+debt coverage at **`17.48x`**.
  - *(d) Defensible Investor Opinion Boundary*: Whether a consumer staple warehouse club would ever suffer a `-20%` top-line shock (since shoppers often trade *down* to Costco during recessions).

---

#### 4.3.2 Chipotle Mexican Grill (`CMG`) — Starter Anchor #2 & ASC 842 Crown Jewel
- **Filing**: Chipotle Mexican Grill, Inc. (`0001058090`), Audited FY2025 Form 10-K (FY Ended `2025-12-31`, Filed `2026-02-04`, Acc `0001058090-26-000009`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/1058090/000105809026000009/cmg-20251231.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2023 | FY2024 | FY2025 |
| :--- | ---: | ---: | ---: |
| Revenue | $9,871.6 | $11,313.9 | $11,925.6 |
| Operating Income (EBIT) | $1,557.8 | $1,916.3 | $1,935.8 |
| Operating Margin | 15.8% | 16.9% | 16.2% |
| Interest Expense (Reported IS) | $0.0 | $0.0 | $0.0 |
| Pre-Tax Income | $1,620.5 | $2,010.2 | $2,009.5 |
| Income Tax Expense | $391.8 | $476.1 | $473.8 |
| Net Income (Consolidated) | $1,228.7 | $1,534.1 | $1,535.8 |
| Net Income (Attributable to Parent) | $1,228.7 | $1,534.1 | $1,535.8 |
| Depreciation & Amortization (CF) | $319.4 | $335.0 | $361.4 |
| Stock-Based Compensation (CF/Note) | $124.0 | $131.7 | $119.5 |
| Operating Cash Flow (OCF) | $1,783.5 | $2,105.1 | $2,113.9 |
| Capital Expenditures (CapEx) | $560.7 | $593.6 | $666.3 |
| Free Cash Flow (OCF - CapEx) | $1,222.8 | $1,511.5 | $1,447.6 |
| Dividends Paid | $0.0 | $0.0 | $0.0 |
| Share Repurchases (Buybacks) | $592.4 | $1,001.6 | $2,425.5 |
| Ending Cash & Restricted Cash (CF) | $586.2 | $778.4 | $385.9 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2024 | FY2025 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $748.5 | $350.6 |
| Restricted Cash (if sep. on BS) | $29.8 | $35.4 |
| Short-Term Marketable Investments | $674.4 | $698.6 |
| Accounts Receivable, net | $144.0 | $156.5 |
| Inventories | $48.9 | $49.5 |
| **Total Current Assets** | $1,780.6 | $1,467.0 |
| Property, Plant & Equipment, net | $2,390.1 | $2,679.4 |
| Operating Lease ROU Assets | $4,000.1 | $4,463.0 |
| Goodwill + Intangibles, net | $21.9 | $21.9 |
| **Total Assets** | $9,204.4 | $8,994.5 |
| Accounts Payable | $210.7 | $212.8 |
| Short-Term / Current Debt | $0.0 | $0.0 |
| **Total Current Liabilities** | $1,168.8 | $1,188.1 |
| Long-Term Debt (Reported BS) | $0.0 | $0.0 |
| Operating Lease Liab. (Curr + LT) | $4,540.6 | $5,075.8 |
| **Total Liabilities** | $5,548.8 | $6,163.9 |
| Retained Earnings (Deficit) | $1,574.2 | $619.9 |
| **Total Book Equity (incl. NCI)** | $3,655.6 | $2,830.6 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check** *(reported in `$ thousands` in 10-K, converted verbatim to `$ millions`)*: `Assets ($8,994.53M) == Liabilities ($6,163.92M) + Equity ($2,830.61M)` (`$0.00M` diff); `IS Net Income ($1,535.76M) == CF Top Line ($1,535.76M)`; `CF Ending Cash ($385.91M) == BS Cash ($350.55M) + Restricted Cash ($35.36M)` (`$0.00M` diff!).
- **Buybacks Exceeding FCF (`167.6%`)**: OCF (`$2,113.93M`, `137.6%` of NI) minus `$666.34M` new-restaurant CapEx generated `$1,447.59M` Headline FCF (`$1,328.05M` SBC-adjusted; SBC `$119.54M` = `8.26%` of FCF, plus `$49.46M` RSU tax withholding). Chipotle repurchased **`$2,425.52M`** of stock (`167.6%` of FCF!), drawing down Cash & Investments (`$1,422.9M → $1,049.1M`) and shrinking Book Equity (`$3,655.6M → $2,830.6M`, Retained Earnings `$1,574.2M → $619.9M`).
- **Pure-Play ASC 842 Lease Debt**: Funded debt is **`$0.00`** (`$500M` JPMorgan revolver completely undrawn, `R73.htm`), yet Operating Lease Liabilities total **`$5,075.81M`** (`$302.38M` current + `$4,773.43M` LT = **`1.79x` Book Equity**, `5.48%` discount rate, `14.1 yr` remaining term, `$7,474.53M` undiscounted, `$544.37M` op lease cost + `$129.31M` variable lease cost, `$834.44M` uncommenced leases, `R65–R69.htm`). ROU assets (`$4,463.01M`) are **`49.6%` of Total Assets**!

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2 — Showstopper): "Zero-Debt Mirage (`83.0%` ROIC Collapses to `21.6%` Under Real Leases!)"**
  - *(a) Filing Location*: Balance Sheets (`R3.htm`: `$0` Debt vs. `$302.4M` curr + `$4,773.4M` LT Operating Lease Liabilities) & Note 8 Leases (`R65–R68.htm`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Calling Chipotle "debt-free" (`Debt/EBITDA = 0.00x`, `ROIC = 83.04%`) OR — worse — running pre-ASC 842 lease capitalization on top of Basis B debt and **double-counting** leases to `$10.2B`!
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_accounting_ratios` shows Basis A (`$0` debt) gives `IC = $1,781.5M`, `ROIC = 83.04%`, `D/EBITDA = 0.00x`, whereas Basis B (`$5,075.8M` leases) expands `IC → $6,857.3M`, drops **`ROIC → 21.57%`**, and lifts **`D/EBITDA → 2.21x`**. Meanwhile, `compute_lease_capitalization` verifies Engine PV = `$5,134.8M` (`+1.16%` vs. 10-K PV) and adds **`+$278.15M` (`+14.37%`) imputed lease interest** back to EBIT (`$1,935.8M → $2,214.0M`).
  - *(d) Defensible Investor Opinion Boundary*: Whether `21.6%` lease-adjusted ROIC and `2.21x` lease-adjusted leverage represent an elite compounder with a wide moat or leave less debt capacity than equity bulls assume.
- **Trap 2 (Lab 1.1): "Cash-Funded Buybacks (`167.6%` of FCF) Shrinking Equity Toward Zero"**
  - *(a) Filing Location*: Cash Flows (`R7.htm`: `Repurchase of common stock -$2,425.5M` vs. `FCF $1,447.6M`) & Balance Sheet (`R3.htm`: Retained Earnings fell `-$954.3M` to `$619.9M`; Book Equity fell `-$824.9M` to `$2,830.6M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Assuming `ROE = 54.26%` jumped because store profits surged (NI was flat: `$1,534.1M → $1,535.8M`), or missing that another year of `$2.4B` buybacks would push Chipotle into `SBUX`-style negative book equity.
  - *(c) Deterministic `core/finance/` Verification Truth*: Deterministic linkage confirms `NI` grew `+0.1%`, while equity fell `-22.6%` due to `$2,425.5M` buybacks funded by `$1,447.6M` FCF + `$373.8M` liquidity drawdown + working capital. Cash recon also teaches `Restricted Cash ($35.36M)` bridging BS Cash (`$350.55M`) to CF Ending Cash (`$385.91M`).
  - *(d) Defensible Investor Opinion Boundary*: Whether aggressively buying back shares during a stock drawdown (CMG 5-yr max drawdown `-49.9%`) creates value or recklessly depletes balance-sheet liquidity ahead of a consumer slowdown.
- **Trap 3 (Lab 1.2 Stress Test): "Fixed Rent & Occupancy Compress All-In Coverage to `3.63x`"**
  - *(a) Filing Location*: Income Statement (`R5.htm`: `Occupancy $624.9M`, `Labor $2,991.7M`, `G&A $652.0M`) & Leases Note (`R66.htm`: `$544.4M` op lease cost, `$278.2M` imputed lease interest).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Claiming Chipotle has "infinite interest coverage" (`$0` interest expense) and therefore zero fixed-charge risk in a recession.
  - *(c) Deterministic `core/finance/` Verification Truth*: Under a `-20%` revenue drop, Chipotle's EBIT drops **`-62.2%`** (`$1,935.8M → $730.8M`, margin `16.2% → 7.7%`, `DOL = 3.11x`), and **All-In Imputed-Lease-Interest Coverage** drops from **`7.96x → 3.63x`** (still comfortable, and cleanly above the `1.5x` revolver fixed-charge covenant in `R73.htm`, but far from "infinite").
  - *(d) Defensible Investor Opinion Boundary*: How flexibly Chipotle can flex hourly store labor (`$2.99B`) downward during a sustained traffic decline without hurting throughput and brand perception.

---

#### 4.3.3 NIKE (`NKE`) — Tier 2 Turnaround, Positive-WC Inventory & SBC Trap
- **Filing**: NIKE, Inc. (`0000320187`), Audited FY2026 Form 10-K (FY Ended `2026-05-31`, Filed `2026-07-15`, Acc `0000320187-26-000088`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/320187/000032018726000088/nke-20260531.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2024 | FY2025 | FY2026 |
| :--- | ---: | ---: | ---: |
| Revenue | $51,362 | $46,309 | $46,398 |
| Operating Income (EBIT) | $6,311 | $3,702 | $3,797 |
| Operating Margin | 12.3% | 8.0% | 8.2% |
| Interest Expense (Reported IS) | -$161 | -$107 | -$50 |
| Pre-Tax Income | $6,700 | $3,885 | $3,900 |
| Income Tax Expense | $1,000 | $666 | $792 |
| Net Income (Consolidated) | $5,700 | $3,219 | $3,108 |
| Net Income (Attributable to Parent) | $5,700 | $3,219 | $3,108 |
| Depreciation & Amortization (CF) | $796 | $775 | $747 |
| Stock-Based Compensation (CF/Note) | $804 | $709 | $715 |
| Operating Cash Flow (OCF) | $7,429 | $3,698 | $2,868 |
| Capital Expenditures (CapEx) | $812 | $430 | $684 |
| Free Cash Flow (OCF - CapEx) | $6,617 | $3,268 | $2,184 |
| Dividends Paid | $2,169 | $2,300 | $2,407 |
| Share Repurchases (Buybacks) | $4,250 | $2,985 | $146 |
| Ending Cash & Restricted Cash (CF) | $9,860 | $7,464 | $7,563 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2025 | FY2026 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $7,464 | $7,563 |
| Short-Term Marketable Investments | $1,687 | $1,464 |
| Accounts Receivable, net | $4,717 | $5,931 |
| Inventories | $7,489 | $7,501 |
| **Total Current Assets** | $23,362 | $24,603 |
| Property, Plant & Equipment, net | $4,828 | $4,796 |
| Operating Lease ROU Assets | $2,712 | $2,838 |
| Goodwill + Intangibles, net | $499 | $499 |
| **Total Assets** | $36,579 | $38,410 |
| Accounts Payable | $3,479 | $3,600 |
| Short-Term / Current Debt | $0 | $2,000 |
| **Total Current Liabilities** | $10,566 | $12,547 |
| Long-Term Debt (Reported BS) | $7,961 | $5,942 |
| Operating Lease Liab. (Curr + LT) | $3,052 | $3,091 |
| **Total Liabilities** | $23,366 | $23,545 |
| Retained Earnings (Deficit) | -$727 | -$155 |
| **Total Book Equity (incl. NCI)** | $13,213 | $14,865 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($38,410M) == Liabilities ($23,545M) + Equity ($14,865M)` (`$0` diff); `IS Net Income ($3,108M) == CF Top Line ($3,108M)`; `CF Ending Cash ($7,563M) == BS Cash ($7,563M)` (plus `$1,464M` ST Investments = `$9,027M` total cash/ST inv).
- **Cash Conversion Erosion & SBC/Dividend Squeeze**: Revenue dropped `-9.7%` from FY24 (`$51.4B → $46.4B`) and EBIT fell `-39.8%` (`$6.3B → $3.8B`). In FY26, **OCF (`$2,868M`) fell below Net Income (`$3,108M`, `92.3%`)** as Accounts Receivable jumped `-$1,207M` (`$4.7B → $5.9B`) and AP/accrued liabilities consumed `-$959M`. After `$684M` CapEx, Headline FCF (`$2,184M`) was **below cash dividends (`$2,407M`, `110.2%` of FCF!)**, while **`$715M` SBC devoured `32.74%` of FCF** (leaving only **`$1,469M` SBC-Adjusted FCF** — `163.9%` dividend coverage deficit!).
- **Unique Balance-Sheet & Interest Edge Cases**: (1) **Negative Retained Earnings (`-$155M`, improved from `-$727M` FY25) alongside Positive Book Equity (`$14,865M`)** thanks to `$15,158M` APIC; (2) **`$1.1B` Supplier Finance Program** sitting inside `$3,600M` AP (`30.6%` of AP, Note 19); (3) Income Statement displays **Net Interest Income `$(50)M`**, hiding **`$323M` cash interest paid** (`R7.htm`) on `$7,942M` bonds (`$2,000M` due FY27) + `$3,091M` operating leases (`3.60%`, 7.7 yr, `$693M` op lease cost + `$453M` variable).

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.1 — Showstopper): "Dividends (`$2.41B`) Exceed FCF (`$2.18B`) While SBC Consumes `32.7%` of FCF!"**
  - *(a) Filing Location*: Cash Flows (`R7.htm`) — `OCF $2,868M`, `CapEx $684M`, `SBC $715M`, `Dividends $2,407M`, `Buybacks $146M` (slashed from `$4,250M` in FY24!).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Assuming Nike's `2.4%`-to-`3%` dividend is safely covered by `$3,108M` Net Income (`77%` earnings payout), without checking cash flow or SBC.
  - *(c) Deterministic `core/finance/` Verification Truth*: `FCF ($2,184M)` covers only `90.7%` of dividends (`110.2%` FCF payout, `116.9%` incl. buybacks), and deducting `$715M` SBC (`24.9%` of OCF, **`32.74%` of FCF**) leaves **`$1,469M` SBC-Adjusted FCF** (`-$938M` short of the dividend alone!).
  - *(d) Defensible Investor Opinion Boundary*: Whether Nike's `$9.0B` cash pile buys management time to restore wholesale/running growth before facing a dividend cut, or whether the dividend is already structurally over-extended.
- **Trap 2 (Lab 1.1 & 1.2): "Positive-WC Inventory (`$7.5B`), `$1.1B` Supplier Finance & Negative Retained Earnings"**
  - *(a) Filing Location*: Balance Sheets (`R5.htm`: `Inventories $7,501M` = `19.5%` of Assets, `AP $3,600M`, `Retained earnings -$155M`, `Equity $14,865M`) & Note 19 Supplier Finance (`$1.1B` confirmed obligations).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Equating `Retained Deficit (-$155M)` with bankruptcy/negative equity (confusing historical buyback accounting with `SBUX`), OR treating `$3,600M` AP as ordinary trade credit when **`30.6%` (`$1.1B`)** is bank-intermediated supplier finance.
  - *(c) Deterministic `core/finance/` Verification Truth*: `NCWC = +$5,507M` (`+11.9%` rev) — the library's only positive-WC consumer operator — tying up cash in footwear inventory while `$1.1B` supplier finance acts as quasi-short-term working-capital funding. Book Equity remains solidly positive (`$14,865M`) via `$15,158M` APIC.
  - *(d) Defensible Investor Opinion Boundary*: Whether `$7.5B` flat YoY inventory represents disciplined cleanup of stale retro franchises or persistent channel overhang requiring further margin-crushing markdowns.
- **Trap 3 (Lab 1.2 Stress Test): "Hidden Gross Interest (`$323M`) + Operating Leverage Breaks EBIT Negative (`-104.9%`)"**
  - *(a) Filing Location*: Income Statement (`R3.htm`: `Interest expense (income), net $(50)M`, `Demand creation $4,754M`, `Operating overhead $11,360M`) vs. Supplemental CF (`R7.htm`: `Cash paid for interest $323M`) & Leases (`R80–R83.htm`: `$3,091M` PV).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Reading `$(50)M` net interest income on the IS and entering `$0` debt-service cost, while ignoring `$16.1B` of sticky marketing/overhead costs (`34.7%` of revenue).
  - *(c) Deterministic `core/finance/` Verification Truth*: Using verified `$323M` gross interest + `$111.3M` imputed lease interest gives `9.00x` all-in baseline coverage (`Debt/EBITDA = 2.43x` Basis B), but a `-20%` revenue shock turns EBIT **`-104.9%` negative (`$3,797M → -$185.2M`, `DOL = 5.24x`, coverage `-0.57x` gross / `-0.17x` all-in)** — right as `$2,000M` of bonds mature in FY27!
  - *(d) Defensible Investor Opinion Boundary*: How much of Nike's `$4.75B` Demand Creation (athlete endorsements, FIFA/NBA contracts) is contractually fixed versus cuttable in a downturn.

---

### 4.4 Archetype 4 — Cyclical / Transition

#### 4.4.1 Exxon Mobil (`XOM`) — Cyclical Heavyweight & Class 2 Diversification Superpower
- **Filing**: Exxon Mobil Corporation (`0000034088`), Audited FY2025 Form 10-K (FY Ended `2025-12-31`, Filed `2026-02-18`, Acc `0000034088-26-000045`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/34088/000003408826000045/xom-20251231.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2023 | FY2024 | FY2025 |
| :--- | ---: | ---: | ---: |
| Revenue | $334,697 | $339,247 | $323,905 |
| R&D Expense (IS/Note) | $900 | $1,000 | $1,200 |
| Operating Income (EBIT) | $43,747 | $39,531 | $33,538 |
| Operating Margin | 13.1% | 11.7% | 10.4% |
| Interest Expense (Reported IS) | $849 | $996 | $603 |
| Pre-Tax Income | $52,783 | $48,873 | $41,268 |
| Income Tax Expense | $15,429 | $13,810 | $11,504 |
| Net Income (Consolidated) | $37,354 | $35,063 | $29,764 |
| Net Income (Attributable to Parent) | $36,010 | $33,680 | $28,844 |
| Depreciation & Amortization (CF) | $20,641 | $23,442 | $25,993 |
| Stock-Based Compensation (CF/Note) | $600 | $800 | $1,000 |
| Operating Cash Flow (OCF) | $55,369 | $55,022 | $51,970 |
| Capital Expenditures (CapEx) | $21,919 | $24,306 | $28,358 |
| Free Cash Flow (OCF - CapEx) | $33,450 | $30,716 | $23,612 |
| Dividends Paid | $14,941 | $16,704 | $17,231 |
| Share Repurchases (Buybacks) | $17,748 | $19,629 | $20,273 |
| Ending Cash & Restricted Cash (CF) | $31,568 | $23,187 | $10,681 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2024 | FY2025 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $23,029 | $10,681 |
| Restricted Cash (if sep. on BS) | $158 | $0 |
| Short-Term Marketable Investments | $0 | $0 |
| Accounts Receivable, net | $43,681 | $44,562 |
| Inventories | $23,524 | $26,302 |
| **Total Current Assets** | $91,990 | $83,382 |
| Property, Plant & Equipment, net | $294,318 | $299,373 |
| Operating Lease ROU Assets | $7,123 | $7,224 |
| Goodwill + Intangibles, net | $0 | $0 |
| **Total Assets** | $453,475 | $448,980 |
| Accounts Payable | $61,297 | $60,911 |
| Short-Term / Current Debt | $4,955 | $9,296 |
| **Total Current Liabilities** | $70,307 | $72,330 |
| Long-Term Debt (Reported BS) | $36,755 | $34,241 |
| Operating Lease Liab. (Curr + LT) | $6,478 | $6,834 |
| Finance Lease Liab. (Total, Footnote) | $2,361 | $2,659 |
| **Total Liabilities** | $182,869 | $182,354 |
| Retained Earnings (Deficit) | $470,903 | $482,494 |
| Noncontrolling Interest (NCI) | $6,901 | $7,240 |
| **Total Book Equity (incl. NCI)** | $270,606 | $266,626 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($448,980M) == Liabilities ($182,354M) + Equity ($266,626M)` (`$0` diff; parent equity `$259,386M` + NCI `$7,240M`); `IS Consolidated Net Income ($29,764M) == CF Top Line ($29,764M)` (parent `$28,844M` + NCI `$920M`); `CF Ending Cash ($10,681M) == BS Cash ($10,681M)` (`$0` restricted cash at FY25 end vs. `$158M` FY24).
- **Heavy D&D Cash Engine vs. Payout Exceeding FCF (`158.8%`)**: Massive `PP&E ($299,373M`, `66.7%` of Assets) drives `$25,993M` Depreciation & Depletion (`R7.htm`), lifting OCF (`$51,970M`) to **`174.6%` of Net Income**. After `$28,358M` CapEx, FCF is `$23,612M` (modest `$1,000M` SBC from `R110.htm` = `4.24%` of FCF). However, XOM paid **`$37,504M`** (`$17,231M` dividends + `$20,273M` buybacks = **`158.8%` of FCF**!), draining Cash by **`-$12.5B`** (`$23.2B → $10.7B`).
- **Capitalized Interest, JV Affiliates & Hidden Leases**: Consolidated core operating EBIT (`$33,538M` on `$323,905M` sales) excludes `$5,064M` non-consolidated equity-affiliate JV income (`$38,602M` incl. JVs) and `$3,269M` other income. Headline debt (`$43,537M`, already including `$2.54B` of `$2,659M` finance leases) omits `$6,834M` Operating Leases hidden inside `AP & accrued ($1,942M)` & `LT obligations ($4,892M)` (`R90–R91.htm`) plus `$3.8B` uncommenced leases (`$3.0B` op + `$0.8B` fin, `R92.htm`). Crucially, Note 27 (`R109.htm`) reveals **`$1,752M` cash interest paid and `$1,534M` capitalized interest** vs. only `$603M` expensed on the IS!

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2 — Showstopper): "Capitalized Interest (`$1,534M`) Makes Interest Coverage Look `4x` Safer Than Reality!"**
  - *(a) Filing Location*: Income Statement (`R3.htm`: `Interest expense $603M`) vs. Note 27 Supplemental Cash Flows (`R109.htm`: `Cash interest paid $1,752M`, `Interest capitalized $1,534M`) & Leases (`R90–R91.htm`: `$6,834M` op leases @ `4.70%`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Computing `Interest Coverage = $33,538M / $603M = 55.62x` directly off the Income Statement and concluding XOM's debt service is nearly zero.
  - *(c) Deterministic `core/finance/` Verification Truth*: Adding `$1,534M` capitalized interest + `$321.2M` imputed lease interest brings **All-In Annual Interest Burden to `$2,458.2M`** (`4.08x` the IS line!), cutting baseline coverage from **`55.62x → 13.77x`** and `-20%` revenue-shock coverage from **`17.65x → 4.46x`** (still strong, but honest!).
  - *(d) Defensible Investor Opinion Boundary*: Whether capitalizing interest on multi-year Guyana/Permian/LNG megaprojects accurately matches financing cost to future production or masks ongoing cash debt service.
- **Trap 2 (Lab 1.1): "`158.8%` FCF Payout Drained `$12.5B` Cash in One Year"**
  - *(a) Filing Location*: Cash Flows (`R7.htm`) — `OCF $51,970M`, `CapEx $28,358M`, `FCF $23,612M` vs. `Dividends $17,231M` + `Buybacks $20,273M` = `$37,504M`; Cash fell from `$23,187M → $10,681M`.
  - *(b) Beginner Concept/Math Error (blocks completion)*: Seeing `OCF = $51.97B` (`175%` of NI) and assuming XOM easily self-funded its `$37.5B` dividends and buybacks without checking CapEx (`$28.4B`).
  - *(c) Deterministic `core/finance/` Verification Truth*: XOM had a **`-$13,892M` post-payout cash deficit** in FY2025, funded by spending half its cash hoard (`-$12.5B`) and adding `+$1.8B` headline debt (`$41.7B → $43.5B`).
  - *(d) Defensible Investor Opinion Boundary*: Whether spending down excess post-2022 windfall cash to maintain steady `$20B/yr` buybacks is smart counter-cyclical capital return or risky if crude oil prices drop further.
- **Trap 3 (Lab 1.2): "Equity-Affiliate JVs (`$5.06B`) & Low Capital-Intensive ROIC (`7.90%`)"**
  - *(a) Filing Location*: Income Statement (`R3.htm`: `Income from equity affiliates $5,064M`, `Other income $3,269M`) & Balance Sheet (`R5.htm`: `PP&E $299.4B`, `Investments & advances` inside `$66.2B` other NCA).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Either (a) treating `$332.2B` "Total revenues and other income" as pure operating sales (mixing JV net profits into top-line revenue), or (b) dismissing XOM's `7.90%` ROIC without checking whether it beats WACC across the commodity cycle.
  - *(c) Deterministic `core/finance/` Verification Truth*: Using core sales (`$323.9B`) and core EBIT (`$33.5B`) on Basis B Invested Capital (`$306.3B`) yields **`7.90%` after-tax ROIC** (`Capital Turnover = 1.06x`), rising to `~9.1%` if JV equity income (`$5.06B`) is credited against the `$40B+` JV investments embedded in Book Equity.
  - *(d) Defensible Investor Opinion Boundary*: Whether an integrated oil & gas major earning `8%–9%` mid-cycle ROIC belongs in a long-term portfolio primarily for its **Class 2 inflation/energy hedge** (`Beta 0.20`, negative correlation to Tech) rather than standalone ROIC compounding.

---

#### 4.4.2 Delta Air Lines (`DAL`) — High-Leverage Stress-Test Break & Prepayment Float
- **Filing**: Delta Air Lines, Inc. (`0000027904`), Audited FY2025 Form 10-K (FY Ended `2025-12-31`, Filed `2026-02-11`, Acc `0000027904-26-000013`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/27904/000002790426000013/dal-20251231.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2023 | FY2024 | FY2025 |
| :--- | ---: | ---: | ---: |
| Revenue | $58,048 | $61,643 | $63,364 |
| Operating Income (EBIT) | $5,521 | $5,995 | $5,822 |
| Operating Margin | 9.5% | 9.7% | 9.2% |
| Interest Expense (Reported IS) | $834 | $747 | $679 |
| Pre-Tax Income | $5,608 | $4,658 | $6,185 |
| Income Tax Expense | $999 | $1,201 | $1,180 |
| Net Income (Consolidated) | $4,609 | $3,457 | $5,005 |
| Net Income (Attributable to Parent) | $4,609 | $3,457 | $5,005 |
| Depreciation & Amortization (CF) | $2,341 | $2,513 | $2,443 |
| Stock-Based Compensation (CF/Note) | $180 | $236 | $313 |
| Operating Cash Flow (OCF) | $6,464 | $8,025 | $8,342 |
| Capital Expenditures (CapEx) | $5,323 | $5,140 | $4,499 |
| Free Cash Flow (OCF - CapEx) | $1,141 | $2,885 | $3,843 |
| Dividends Paid | $128 | $321 | $440 |
| Share Repurchases (Buybacks) | $0 | $0 | $0 |
| Ending Cash & Restricted Cash (CF) | $3,395 | $3,421 | $4,501 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2024 | FY2025 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $3,069 | $4,310 |
| Restricted Cash (if sep. on BS) | $352 | $191 |
| Short-Term Marketable Investments | $0 | $0 |
| Accounts Receivable, net | $3,224 | $2,850 |
| Inventories | $1,428 | $1,601 |
| **Total Current Assets** | $9,844 | $10,968 |
| Property, Plant & Equipment, net | $37,595 | $39,743 |
| Operating Lease ROU Assets | $6,644 | $6,244 |
| Goodwill + Intangibles, net | $15,728 | $15,719 |
| **Total Assets** | $75,372 | $81,317 |
| Accounts Payable | $4,650 | $5,226 |
| Short-Term / Current Debt | $2,175 | $1,605 |
| **Total Current Liabilities** | $26,670 | $27,624 |
| Long-Term Debt (Reported BS) | $14,019 | $12,507 |
| Operating Lease Liab. (Curr + LT) | $6,577 | $6,162 |
| Finance Lease Liab. (Total, Footnote) | $847 | $805 |
| **Total Liabilities** | $60,079 | $60,464 |
| Retained Earnings (Deficit) | $8,783 | $13,343 |
| **Total Book Equity (incl. NCI)** | $15,293 | $20,853 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($81,317M) == Liabilities ($60,464M) + Equity ($20,853M)` (`$0` diff); `IS Net Income ($5,005M) == CF Top Line ($5,005M)`; `CF Ending Cash ($4,501M) == BS Cash ($4,310M) + Restricted Cash ($191M)` (`$0` diff!).
- **Non-Cash Equity Gain & Customer Float**: FY25 Net Income (`$5,005M`) was inflated by **`$1,212M` non-cash Gain on Investments** (`R5.htm`/`R7.htm`, reversing `-$319M` FY24 loss). OCF (`$8,342M`, `166.7%` of NI) strips out that gain and adds `$2,443M` D&A; CapEx (`$4,499M` aircraft/ground) yields `$3,843M` FCF (`$3,530M` SBC-adjusted; **`$313M` SBC is NOT broken out on the CF face — only in Note 15 `R88.htm`!**). Massive customer prepayments — **Air Traffic Liability (`$7,157M`) + SkyMiles Loyalty Deferred Revenue (`$9,262M`: `$4,876M` curr + `$4,386M` LT)** — drive **`NCWC = -$18,552M` (`-29.3%` rev)** and a `0.40x` Current Ratio (`0.26x` Quick).
- **Dual Lease Exposure**: Headline debt (`$14,112M`, already including `$805M` finance leases) + Operating Lease Liabilities (`$6,162M`: `$809M` curr + `$5,353M` LT, `4.21%`, 12 yr) = **`$20,274M` Basis B Debt** (`D/EBITDA = 2.45x`, ROIC `15.37% → 12.80%`). Note 8 (`R68.htm`) also discloses **`$3,343M` of variable lease costs** (airport landing/terminal fees) — **`3.4x`** the `$976M` fixed operating lease cost!

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.2 — Showstopper): "`-20%` Revenue Shock Obliterates EBIT (`-133.4%`) & Breaks Debt Coverage (`-2.29x`)"**
  - *(a) Filing Location*: Income Statement (`R5.htm`: `Salaries $17,520M`, `Contracted $4,617M`, `D&A $2,443M`, `Maintenance $2,432M`, `Fuel $9,819M`) & Debt/Leases (`R3.htm`, `R66–R70.htm`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Looking at healthy boom-year ratios (`ROE 24.0%`, `ROIC 12.8%`, `Gross Int. Cov. 6.85x`) and rating Delta as an investment-grade "safe steady compounder" without stress-testing fixed airline costs.
  - *(c) Deterministic `core/finance/` Verification Truth*: Under Lab 1.2's `-20%` revenue shock, Delta's `$33.0B` fixed fleet/pilot/ground cost base produces **`DOL = 6.67x`**, crashing EBIT **`-133.4%` (`$5,822M → -$1,942.5M`)** and driving Interest Coverage deeply negative (`-2.29x` gross / `-1.52x` all-in vs. `$1,109.4M` cash + imputed-lease interest) — the library's sharpest demonstration of cyclical leverage risk.
  - *(d) Defensible Investor Opinion Boundary*: Whether Delta's premium-cabin mix and high-margin American Express SkyMiles partnership (`$9.3B` loyalty deferred revenue) have structurally reduced airline cyclicality compared to pre-2020 downturns.
- **Trap 2 (Lab 1.1): "`$1,212M` Non-Cash Investment Gain Inflated NI by `24%` + Hidden `$313M` SBC"**
  - *(a) Filing Location*: Income Statement (`R5.htm`: `Gain/(loss) on investments, net +$1,212M` vs. `-$319M` FY24), Cash Flows (`R7.htm`: SBC omitted as standalone line), and Note 15 (`R88.htm`: `Equity compensation expense $313M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Celebrating `+44.8%` Net Income growth (`$3,457M → $5,005M`) when **Operating Income actually *fell* `-2.9%`** (`$5,995M → $5,822M`), or assuming `SBC = $0` because it isn't on the CF face.
  - *(c) Deterministic `core/finance/` Verification Truth*: Stripping out the `$1,531M` YoY swing in non-cash investment mark-to-market (`-$319M → +$1,212M`) exposes flat core operating profit, while `OCF ($8,342M)` stayed solid (+4.0% YoY) and Note 15 confirms `$313M` SBC (`8.14%` of FCF).
  - *(d) Defensible Investor Opinion Boundary*: Whether Delta's strategic stakes in foreign partner airlines (Air France-KLM, LATAM, Korean Air) are core network assets or noisy non-operating financial bets.
- **Trap 3 (Lab 1.1 & 1.2): "`0.40x` Current Ratio — Good Prepayment Float Until Flights Cancel!"**
  - *(a) Filing Location*: Balance Sheet (`R3.htm`: `Air traffic liability $7,157M` + `Current loyalty deferred rev $4,876M` = `$12,033M` deferred revenue inside `$27,624M` CL) & Leases (`R68.htm`: `$3,343M` variable airport lease cost).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Either treating `0.40x` Current Ratio identically to `COST`'s safe negative working capital OR ignoring that ticket prepayments turn into immediate cash refund demands during a travel shock.
  - *(c) Deterministic `core/finance/` Verification Truth*: Delta's `-$18,552M` NCWC (`-29.3%` rev) provides massive free financing during growth (`Current Ratio 0.40x`), but unlike `COST` (where customers can't refund last month's groceries), an airline shock halts forward bookings and reverses Air Traffic Liability into a sudden liquidity drain.
  - *(d) Defensible Investor Opinion Boundary*: How much unrestricted cash + revolver liquidity (`$4.3B` cash) an airline must carry to safely offset `$7.2B` of unearned ticket liability.

---

#### 4.4.3 Intel (`INTC`) — Tier 2 Advanced Turnaround, Reverse-Sign R&D Cap & CHIPS Accounting
- **Filing**: Intel Corporation (`0000050863`), Audited FY2025 Form 10-K (FY Ended `2025-12-27`, Filed `2026-01-23`, Acc `0000050863-26-000011`) — [Direct SEC EDGAR 10-K](https://www.sec.gov/Archives/edgar/data/50863/000005086326000011/intc-20251227.htm)

**Audited 3-Year Income & Cash Flow Summary (`$ millions`)**

| Line Item | FY2023 | FY2024 | FY2025 |
| :--- | ---: | ---: | ---: |
| Revenue | $54,228 | $53,101 | $52,853 |
| R&D Expense (IS/Note) | $16,046 | $16,546 | $13,774 |
| Operating Income (EBIT) | $93 | -$11,678 | -$2,214 |
| Operating Margin | 0.2% | -22.0% | -4.2% |
| Interest Expense (Reported IS) | $878 | $1,034 | $1,091 |
| Pre-Tax Income | $762 | -$11,210 | $1,557 |
| Income Tax Expense | -$913 | $8,023 | $1,531 |
| Net Income (Consolidated) | $1,675 | -$19,233 | $26 |
| Net Income (Attributable to Parent) | $1,689 | -$18,756 | -$267 |
| Depreciation & Amortization (CF) | $9,602 | $11,379 | $11,706 |
| Stock-Based Compensation (CF/Note) | $3,229 | $3,410 | $2,434 |
| Operating Cash Flow (OCF) | $11,471 | $8,288 | $9,697 |
| Capital Expenditures (CapEx) | $25,750 | $23,944 | $14,646 |
| Free Cash Flow (OCF - CapEx) | -$14,279 | -$15,656 | -$4,949 |
| Dividends Paid | $3,088 | $1,599 | $0 |
| Share Repurchases (Buybacks) | $0 | $0 | $0 |
| Ending Cash & Restricted Cash (CF) | $7,079 | $8,249 | $14,712 |

**Audited 2-Year Balance Sheet Summary (`$ millions`)**

| Balance Sheet Line | FY2024 | FY2025 |
| :--- | ---: | ---: |
| Cash & Cash Equivalents | $8,249 | $14,265 |
| Restricted Cash (if sep. on BS) | $0 | $447 |
| Short-Term Marketable Investments | $13,813 | $23,151 |
| Accounts Receivable, net | $3,478 | $3,839 |
| Inventories | $12,198 | $11,618 |
| **Total Current Assets** | $47,324 | $63,688 |
| Property, Plant & Equipment, net | $107,919 | $105,414 |
| Operating Lease ROU Assets | $457 | $421 |
| Goodwill + Intangibles, net | $28,384 | $26,684 |
| **Total Assets** | $196,485 | $211,429 |
| Accounts Payable | $12,556 | $9,882 |
| Short-Term / Current Debt | $3,729 | $2,499 |
| **Total Current Liabilities** | $35,666 | $31,575 |
| Long-Term Debt (Reported BS) | $46,282 | $44,086 |
| Operating Lease Liab. (Curr + LT) | $460 | $391 |
| Finance Lease Liab. (Total, Footnote) | $0 | $133 |
| **Total Liabilities** | $91,453 | $85,069 |
| Retained Earnings (Deficit) | $49,032 | $48,983 |
| Noncontrolling Interest (NCI) | $5,762 | $12,079 |
| **Total Book Equity (incl. NCI)** | $105,032 | $126,360 |

**Verified Cross-Statement Linkages & Edge-Case Audit**

- **Accounting Identity Check**: `Assets ($211,429M) == Liabilities ($85,069M) + Equity ($126,360M)` (`$0` diff; parent equity `$114,281M` + NCI `$12,079M`); `IS Consolidated Net Income (+$26M) == CF Top Line (+$26M)` (parent **`-$267M` loss** + NCI `+$293M`); `CF Ending Cash ($14,712M) == BS Cash ($14,265M) + Restricted Cash ($447M)` (`$0` diff!; plus `$23,151M` ST Investments = `$37,416M` total cash/ST inv).
- **GAAP Profit Illusion vs. Cash Burn & External Lifelines**: Core operations lost **`-$2,214M` EBIT** (`-$23M` ex-`$2,191M` restructuring), yet Consolidated Net Income scraped positive (`+$26M`) ONLY because of a **`+$5,553M` one-time gain on divesting 51% of Altera** (`$5,323M` net divestitures, `R68.htm`), partly offset by `-$1,796M` mark-to-market loss on U.S. Commerce Dept Escrowed Shares and a `98.3%` distorted tax bill (`$1,531M` on `$1,557M` pretax). OCF (`+$9,697M`) stayed positive solely via `$11,706M` D&A + `$2,434M` SBC, while `$14,646M` investing CapEx (+ `$3,026M` financing PP&E!) drove **Headline FCF to `-$4,949M`** (`-$7,383M` SBC-adjusted; dividend cut to `$0`). Intel stayed liquid by raising **`$12,706M` equity/warrants/Escrowed Shares** (incl. `$5.7B` U.S. Dept of Commerce, `R66.htm`), **`$5,108M` SCIP fab partner contributions** (lifting NCI to `$12,079M`), and **`$6,157M` divestiture proceeds**!
- **Capitalized Interest, Gov Grants & Reverse R&D Cap**: Gross interest expense (`$1,091M`) hides **`$1,200M` capitalized interest** (`R68.htm`; `$2,309.4M` all-in interest burden). Cumulative government incentives/CHIPS ITC netted **`$16,100M`** directly off PP&E (`$6,700M` in FY25), reducing FY25 depreciation expense by **`$1,000M`** (`R66.htm`).

**Class 1 Real-World Lab Trap Cards**

- **Trap 1 (Lab 1.1 — Showstopper): "`+$9.7B` Operating Cash Flow Masks `-$4.95B` FCF Burn & `$24B` External Lifelines"**
  - *(a) Filing Location*: Income Statement (`R3.htm`: `EBIT -$2,214M`, `NI +$26M`), Cash Flows (`R7.htm`: `OCF +$9,697M`, `CapEx -$14,646M`, `Financing PP&E -$3,026M`, `Equity/warrants +$12,706M`, `SCIP partner contrib. +$5,108M`, `Divestitures +$6,157M`), and Note 11 (`R68.htm`: `Altera gain +$5,553M`, `Escrowed Shares loss -$1,796M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Seeing "returned to profit (`+$26M` NI) with `+$9.7B` OCF and `$37.4B` cash!" and concluding Intel is self-funding its foundry turnaround.
  - *(c) Deterministic `core/finance/` Verification Truth*: Removing the one-time `$5,553M` Altera gain exposes an operating loss (`-$2,214M` EBIT); subtracting CapEx produces **`-$4,949M` Headline FCF** (`-$7,383M` ex-`$2,434M` SBC, or `-$7,975M` incl. `$3,026M` financing PP&E). The `$15.4B` YoY cash/ST-inv jump came entirely from selling assets, issuing equity/Commerce shares, and SCIP partner equity.
  - *(d) Defensible Investor Opinion Boundary*: Whether Intel's `$105.4B` fab PP&E (net of `$16.1B` CHIPS/gov grants) is a priceless strategic U.S. foundry asset about to inflect or a sunk-cost capital trap.
- **Trap 2 (Lab 1.2 — Unique Reverse-Sign Demo): "Cutting R&D Makes R&D Capitalization *Reduce* EBIT by `-$2.0B`!"**
  - *(a) Filing Location*: Income Statement (`R3.htm`: FY25 R&D `$13,774M`, cut `-16.8%` from `$16,546M` in FY24) & 5-year XBRL R&D history (`$13.6B, $15.2B, $17.5B, $16.0B, $16.5B`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Blindly memorizing "capitalizing R&D always increases EBIT!" (true only when R&D is *growing*, as at `NVDA`/`LLY`/`MSFT`).
  - *(c) Deterministic `core/finance/` Verification Truth*: `compute_rd_capitalization` (5-yr life) computes `$15,773.2M` amortization vs. `$13,774.0M` current R&D, producing a **negative `-$1,999.2M` EBIT adjustment** (`EBIT -$2,214M → -$4,213.2M`, `Op Margin -4.19% → -7.97%`, `After-Tax ROIC -1.29% → -1.82%`) alongside a `$46,687.6M` unamortized Research Asset.
  - *(d) Defensible Investor Opinion Boundary*: Whether cutting R&D by `$2.8B` restores long-overdue engineering discipline or starves 18A/14A process-node competitiveness against TSMC.
- **Trap 3 (Lab 1.2): "`$1.2B` Capitalized Interest, `$16.1B` Government Grants Netting PP&E & `$12.1B` NCI"**
  - *(a) Filing Location*: Government Incentives Note (`R66.htm`: `$16,100M` cumulative PP&E reduction, `$1,000M` FY25 depreciation reduction), Interest Note (`R68.htm`: `$1,200M` capitalized interest), and Balance Sheet (`R4.htm`: `NCI $12,079M`, `Debt $46,585M`).
  - *(b) Beginner Concept/Math Error (blocks completion)*: Ignoring `$1,200M` capitalized interest (understating annual interest burden by `52%`), missing that `$1,000M` of government grant netting artificially *boosted* FY25 gross margin, or attributing 100% of Arizona/Ireland fab cash flows to Intel shareholders despite `$12.1B` SCIP Noncontrolling Interest.
  - *(c) Deterministic `core/finance/` Verification Truth*: Baseline gross coverage is already negative (`-2.03x`; `-0.95x` all-in against `$2,309.4M` total interest). Under a `-20%` revenue shock, EBIT falls to **`-$5,889.0M`** (`-$8,040.4M` holding `$10.8B` fab D&A fixed; coverage `-5.40x` gross / `-2.54x` all-in), showing why `Debt/EBITDA = 4.95x` is only survivable because of the `$37.4B` cash/ST-investment war chest.
  - *(d) Defensible Investor Opinion Boundary*: How much credit risk is backstopped by implicit U.S. government strategic support (given Commerce's `$5.7B` equity/warrant stake) versus standalone bondholder recovery.

---

## 5. Class 2 Diversification — 60-Month Return, Risk & Correlation Analysis

- **Primary Market Data Source**: `Yahoo Finance v8 chart API (https://query1.finance.yahoo.com/v8/finance/chart/{TICKER}?interval=1mo&range=6y, adjclose)`
- **Exact Sample Window**: **`2021-11` through `2026-11`** (`n = 60` completed monthly adjusted-close total-return intervals, capturing the 2022 Fed rate shock, 2023–2025 AI boom, energy cycle, GLP-1 pharma boom, consumer bifurcation, and 2026 volatility).
- **Methodology**: Annualized CAGR (`(P_end / P_start)^(12/60) - 1`), annualized sample volatility (`stdev_monthly * sqrt(12)`), peak-to-trough max drawdown on monthly cumulative wealth, OLS Beta vs. `SPY` (`cov(r_i, r_spy) / var(r_spy)`), and Pearson pairwise correlation matrix computed in pure Python.

### 5.1 Single-Stock 5-Year Risk/Return Profile (10 Candidates + `SPY` + Audited Backups)

| Ticker | Archetype / Benchmark | 5-Yr CAGR | Ann. Volatility | Max Drawdown | Beta vs. `SPY` | Corr. vs. `SPY` |
| :---: | :--- | ---: | ---: | ---: | ---: | ---: |
| **PG** | Mature Cash-Cow (Staples) | +6.36% | 19.24% | -21.46% | 0.34 | 0.27 |
| **MSFT** | Mature Cash-Cow (Tech) | +8.96% | 26.50% | -30.53% | 1.06 | 0.62 |
| **NVDA** | R&D-Heavy Growth (Tech) | +36.21% | 50.48% | -62.82% | 2.32 | 0.71 |
| **LLY** | R&D-Heavy Growth (Health Care) | +42.47% | 32.49% | -23.11% | 0.40 | 0.19 |
| **COST** | Inv. / Lease-Heavy (Staples) | +16.77% | 23.46% | -20.32% | 0.82 | 0.54 |
| **CMG** | Inv. / Lease-Heavy (Cons. Discr.) | +2.52% | 33.48% | -49.85% | 0.92 | 0.43 |
| **NKE** | Inv. / Lease-Heavy (Cons. Discr.) | -25.15% | 31.65% | -77.08% | 1.02 | 0.50 |
| **XOM** | Cyclical / Transition (Energy) | +26.14% | 28.02% | -18.87% | 0.20 | 0.11 |
| **DAL** | Cyclical / Transition (Industrials) | +19.19% | 39.77% | -37.96% | 1.39 | 0.54 |
| **INTC** | Cyclical / Transition (Tech) | +5.34% | 75.42% | -60.82% | 2.43 | 0.50 |
| **SPY** | **S&P 500 ETF Benchmark** | +11.46% | 15.55% | -23.93% | 1.00 | 1.00 |
| **GOOGL** | *Backup #1 (Comm. Services)* | +15.99% | 32.31% | -39.09% | 1.20 | 0.58 |
| **WMT** | *Backup #2 (Consumer Staples)* | +24.18% | 21.62% | -20.89% | 0.50 | 0.36 |

### 5.2 Full 10×10 + `SPY` Pairwise Monthly Return Correlation Matrix (`2021-11` to `2026-11`)

| Ticker | **PG** | **MSFT** | **NVDA** | **LLY** | **COST** | **CMG** | **NKE** | **XOM** | **DAL** | **INTC** | **SPY** |
| :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **PG** | 1.00 | **+0.10** | **-0.05** | +0.26 | +0.41 | +0.30 | +0.40 | +0.15 | +0.15 | **+0.07** | +0.27 |
| **MSFT** | **+0.10** | 1.00 | *+0.62* | **+0.09** | +0.27 | +0.34 | +0.38 | **-0.06** | +0.13 | +0.14 | *+0.62* |
| **NVDA** | **-0.05** | *+0.62* | 1.00 | **+0.08** | +0.37 | +0.27 | +0.28 | **+0.00** | +0.32 | +0.29 | *+0.71* |
| **LLY** | +0.26 | **+0.09** | **+0.08** | 1.00 | +0.23 | +0.24 | +0.14 | **-0.02** | **+0.04** | **+0.02** | +0.19 |
| **COST** | +0.41 | +0.27 | +0.37 | +0.23 | 1.00 | *+0.50* | +0.35 | **+0.04** | +0.23 | **+0.06** | *+0.54* |
| **CMG** | +0.30 | +0.34 | +0.27 | +0.24 | *+0.50* | 1.00 | +0.34 | **-0.02** | +0.24 | **+0.05** | +0.43 |
| **NKE** | +0.40 | +0.38 | +0.28 | +0.14 | +0.35 | +0.34 | 1.00 | +0.26 | +0.38 | **-0.08** | *+0.50* |
| **XOM** | +0.15 | **-0.06** | **+0.00** | **-0.02** | **+0.04** | **-0.02** | +0.26 | 1.00 | +0.11 | -0.13 | +0.11 |
| **DAL** | +0.15 | +0.13 | +0.32 | **+0.04** | +0.23 | +0.24 | +0.38 | +0.11 | 1.00 | +0.18 | *+0.54* |
| **INTC** | **+0.07** | +0.14 | +0.29 | **+0.02** | **+0.06** | **+0.05** | **-0.08** | -0.13 | +0.18 | 1.00 | *+0.50* |
| **SPY** | +0.27 | *+0.62* | *+0.71* | +0.19 | *+0.54* | +0.43 | *+0.50* | +0.11 | *+0.54* | *+0.50* | 1.00 |

> *Bold values mark near-zero or negative correlations (`|r| <= 0.10`, ideal Class 2 diversifiers); italicized values mark high co-movement (`r >= 0.50`, false-diversification pairs). Notice **`XOM`** (`r = -0.13` to `+0.15` vs. 8 of 9 peers) and **`LLY`** (`r = -0.02` to `+0.09` vs. `MSFT`, `NVDA`, `XOM`, `DAL`, `INTC`) provide textbook cross-cycle ballast, whereas **`MSFT` + `NVDA`** (`r = +0.62`), **`COST` + `CMG`** (`r = +0.50`), and backup **`COST` + `WMT`** (`r = +0.68`) move tightly together.*

### 5.3 Optimal Equal-Weighted Baskets vs. "False Diversification" Contrasts (Class 2 Real-World Lab)

Exhaustive brute-force evaluation of all `C(10,3)=120`, `C(10,4)=210`, and `C(10,5)=252` equal-weighted portfolios (rebalanced monthly over `2021-11` to `2026-11`) demonstrates genuine risk reduction vs. naive name-count diversification:

| Lab Category | Equal-Weighted Basket | Archetypes Covered | Avg Pairwise `r` | Avg Single-Stock Vol | **Portfolio Vol** | **Vol Reduction** | Portfolio Max DD | Portfolio CAGR | Beta vs. `SPY` |
| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Best 4-Stock All-4-Archetypes (Flagship)** | `MSFT` + `LLY` + `COST` + `XOM` | 4 / 4 | +0.091 | 27.62% | **15.53%** | **-43.8%** | -9.93% | +26.12% | 0.62 |
| **Best 5-Stock All-4-Archetypes (Lowest Vol)** | `PG` + `MSFT` + `LLY` + `COST` + `XOM` | 4 / 4 | +0.146 | 25.94% | **14.39%** | **-44.5%** | -9.75% | +22.27% | 0.56 |
| Best 4-Stock Lowest Volatility | `PG` + `MSFT` + `COST` + `XOM` | 3 / 4 | +0.151 | 24.30% | **14.44%** | **-40.6%** | -12.43% | +16.47% | 0.60 |
| Best 3-Stock Highest Vol Reduction | `MSFT` + `LLY` + `XOM` | 3 / 4 | +0.004 | 29.00% | **16.92%** | **-41.7%** | -9.01% | +28.47% | 0.55 |
| Best 3-Stock Lowest Volatility | `PG` + `MSFT` + `XOM` | 2 / 4 | +0.063 | 24.59% | **15.03%** | **-38.9%** | -11.89% | +15.63% | 0.53 |
| Lowest-Correlation 3-Stock (Extreme) | `LLY` + `XOM` + `INTC` | 2 / 4 | -0.045 | 45.31% | **27.93%** | **-38.4%** | -22.29% | +32.88% | 1.01 |
| Highest Vol-Reduction 5-Stock | `LLY` + `CMG` + `NKE` + `XOM` + `INTC` | 3 / 4 | +0.080 | 40.21% | **20.96%** | **-47.9%** | -21.67% | +15.17% | 0.99 |
| *False Diversification Contrast (3-Stock)* | `MSFT` + `NVDA` + `COST` | 3 / 4 | +0.420 | 33.48% | **27.22%** | **-18.7%** | -37.06% | +23.20% | 1.40 |
| *False Diversification Contrast (4-Stock)* | `MSFT` + `NVDA` + `COST` + `CMG` | 3 / 4 | +0.395 | 33.48% | **25.11%** | **-25.0%** | -31.21% | +18.92% | 1.28 |
| *False Diversification Contrast (5-Stock)* | `MSFT` + `NVDA` + `COST` + `CMG` + `NKE` | 3 / 4 | +0.371 | 33.11% | **23.53%** | **-28.9%** | -35.18% | +9.38% | 1.23 |
| **Benchmark (`SPY` — 500 Stocks)** | `SPY` | Market | — | 15.55% | **15.55%** | — | -23.93% | +11.46% | 1.00 |

> **Class 2 Pedagogical Punchline**: A **4-stock** equal-weighted basket spanning all 4 archetypes (`MSFT + LLY + COST + XOM`, avg `r = +0.091`) cuts volatility **`-43.8%`** (`27.62% → 15.53%`), matching the 500-stock `SPY` (`15.55%`) with less than half the max drawdown (`-9.93%` vs. `-23.93%`) — and adding `PG` (`PG + MSFT + LLY + COST + XOM`) drops volatility to **`14.39%`** (below `SPY`!). By contrast, a popular "brand-name" 4-stock basket (`MSFT + NVDA + COST + CMG`, avg `r = +0.395`) achieves only **`-25.0%`** volatility reduction (`25.11%` vol, `-31.21%` max drawdown) — proving visually that **correlation, not stock count**, drives diversification.

---

## 6. `core/finance/` & `content/datasets/real_statements.json` Schema Extension Proposals for #78

Running Diversified's existing deterministic engine against live FY2025/FY2026 SEC Form 10-Ks surfaced **6 concrete, narrow extensions** that #78 should lock before implementation (all preserving the strict Python-stdlib boundary in `core/finance/` and `<= 300` lines per file):

1. **ASC 842 Post-2019 Guard + Damodaran `Thereafter` Spread in `core/finance/adjustments.py:compute_lease_capitalization` (`L91-L117`)**:
   - *Gap*: Today's function unconditionally sets `adjusted_debt = stated_debt + pv_leases` and `adjusted_ebit = stated_ebit + current_lease_expense - lease_depreciation`. On post-2019 US GAAP 10-Ks (`CMG`, `DAL`, `NKE`, `COST`, `MSFT`), operating lease liabilities are **already on the Balance Sheet**, creating a severe double-count hazard (`CMG` debt doubles from `$5.08B → $10.21B`!).
   - *Proposal*: Add `post_asc842: bool = True`, optional `thereafter_commitment: float = 0.0` (auto-spreading via `round(thereafter / avg(y1..y5))`), and `reported_lease_liability_pv: float | None = None`. When `post_asc842=True` and `stated_debt` already includes on-BS leases, do not re-add `pv_leases` to debt, and offer clean imputed-interest EBIT uplift (`stated_ebit + pv * discount_rate`). Track `uncommenced_lease_commitments` as an informational disclosure warning (`MSFT $329.1B`, `NVDA $22.7B`).

2. **Marketable Securities, Lease Liabilities & NCI in `core/finance/statements.py:compute_balance_sheet` (`L126-L182`)**:
   - *Gap*: Currently lumps only `cash`, `accounts_receivable`, `inventory`, `other_current_assets` — forcing `short_term_investments` (`MSFT $55.9B`, `NVDA $52.0B`, `INTC $23.2B`) into `other_current_assets`, which corrupts operating NCWC and Quick Ratio, and lacks explicit `operating_lease_liabilities_current/noncurrent`, `finance_lease_liabilities`, `rou_assets`, and `noncontrolling_interest` (`INTC $12.1B`, `XOM $7.2B`).
   - *Proposal*: Add optional default-`0.0` fields (`short_term_investments`, `restricted_cash`, `rou_assets`, `other_noncurrent_assets`, `operating_lease_current`, `operating_lease_noncurrent`, `finance_lease_total`, `noncontrolling_interest`) so existing `KO`/`NFLX`/`PTON` tests stay 100% backwards-compatible while FY2025/2026 10-Ks reconcile to the penny.

3. **All-In Interest Coverage & Edge-Case Guards in `core/finance/adjustments.py:compute_accounting_ratios` (`L120-L173`)**:
   - *Gap*: Uses only a single `interest_expense` input, missing capitalized interest (`XOM $1,534M`, `INTC $1,200M`), imputed lease interest (`CMG $278.2M`, `DAL $259.4M`), net-interest-income presentation (`NKE $(50)M` IS vs. `$323M` cash paid), and negative book equity (`SBUX` if ever added later).
   - *Proposal*: Add optional `capitalized_interest: float = 0.0` and `imputed_lease_interest: float = 0.0` returning both `interest_coverage` (headline) and `all_in_interest_coverage = (ebit + imputed_lease_interest) / (interest_expense + capitalized_interest + imputed_lease_interest)`, plus a deterministic `stress_test_revenue_shock(revenue, variable_cost, fixed_cost, shock_pct, ...)` helper for Lab 1.2.

4. **SBC-Adjusted FCF, RSU Tax Withholdings & Restricted Cash Bridge in `core/finance/statements.py:compute_cash_flow_statement` (`L185-L226`)**:
   - *Gap*: Currently computes only headline `fcf = ocf - capex` and lacks `sbc`, `rsu_tax_withholdings`, `non_cash_investment_gains`, and `restricted_cash` reconciliation fields required by Lab 1.1.
   - *Proposal*: Add optional default-`0.0` fields outputting `sbc_adjusted_fcf`, `sbc_pct_of_fcf`, `rsu_tax_adjusted_fcf`, and `ending_cash_and_restricted`.

5. **New Stdlib-Only Module `core/finance/portfolio.py` for Class 2 Diversification Labs**:
   - *Gap*: `core/finance/` has no deterministic portfolio-variance, covariance/correlation matrix, beta, CAGR, or max-drawdown functions.
   - *Proposal*: Add a compact (`~150`-line, stdlib-only `math`/`statistics`) module computing single-asset stats, pairwise correlation matrices, equal-weighted (or custom-weight) portfolio volatility, and volatility-reduction percentage for **Visual** sliders and Lab 2 grading.

6. **Extended Curated Dataset Schema (`content/datasets/real_statements.json` or `real_world_lab_library.json`)**:
   - *Proposal*: Keep `KO`/`NFLX`/`PTON` untouched for Class 1 **Lessons** (`real_statements.json`) and add a sibling or versioned `lab_companies` block containing per-company `filing_metadata` (`cik`, `fy_label`, `fy_end`, `filing_date`, `accession`, `edgar_url`), `archetype`, `tier` (`core_8` | `advanced_2`), `starter_anchor` (`bool`), 3-year `statements`, `multi_year_rd` array, `lease_schedule` (`y1_5`, `thereafter`, `discount_rate_pct`, `reported_pv`, `uncommenced_m`, `bs_location`), `lab_traps` (structured Lab 1.1/1.2 Trap Cards), and `monthly_returns_60m` (`2021-11`..`2026-11`).

---

## 7. Primary Sources & Reproducibility Index

### 7.1 Audited SEC EDGAR Form 10-K Filings & Verified Footnote Report Pointers (`R*.htm`)

| Ticker | Primary Form 10-K Filing URL (SEC EDGAR) | Key Statement & Footnote Report Files Audited (`R*.htm`) |
| :---: | :--- | :--- |
| **PG** | [0000080424-26-000103](https://www.sec.gov/Archives/edgar/data/80424/000008042426000103/pg-20260630.htm) | `R3` (IS), `R6` (BS), `R10` (CF), `R13` (Supplemental PP&E/Accrued/Other LT Leases), `R38` (Debt), `R92–R95` (Leases) |
| **MSFT** | [0001193125-26-323660](https://www.sec.gov/Archives/edgar/data/789019/000119312526323660/msft-20260630.htm) | `R2` (IS), `R4` (BS), `R6` (CF), `R38` (Debt), `R48` (Other Income/Gross Interest), `R89–R93` (Leases incl. `$329.1B` Uncommenced & `$66.6B` Finance Leases) |
| **NVDA** | [0001045810-26-000021](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000021/nvda-20260125.htm) | `R3` (IS), `R5` (BS), `R9` (CF incl. Groq & RSU Tax), `R39` (Debt), `R86–R88` (Leases incl. `$22.7B` Uncommenced) |
| **LLY** | [0000059478-26-000013](https://www.sec.gov/Archives/edgar/data/59478/000005947826000013/lly-20251231.htm) | `R3` (IS), `R5` (BS incl. `$17.4B` Sales Rebates), `R9` (CF), `R20`/`R39`/`R75` (Borrowings, `$13.25B` Bonds & `$895M` Interest), `R71` (Leases) |
| **COST** | [0000909832-26-000093](https://www.sec.gov/Archives/edgar/data/909832/000090983226000093/cost-20260830.htm) | `R3` (IS), `R5` (BS), `R8` (CF), `R27` (Debt), `R51–R54` (Leases incl. `$1,413M` Finance Leases & `$1,667M` Uncommenced) |
| **CMG** | [0001058090-26-000009](https://www.sec.gov/Archives/edgar/data/1058090/000105809026000009/cmg-20251231.htm) | `R3` (BS), `R5` (IS), `R7` (CF), `R19`/`R73` (`$500M` Undrawn Revolver), `R65–R69` (Leases incl. `$5,075.8M` PV & `$834.4M` Uncommenced) |
| **NKE** | [0000320187-26-000088](https://www.sec.gov/Archives/edgar/data/320187/000032018726000088/nke-20260531.htm) | `R3` (IS), `R5` (BS), `R7` (CF incl. `$323M` Cash Int.), `R36` (Debt), `R52`/`R63` (Note 19 `$1.1B` Supplier Finance), `R80–R83` (Leases) |
| **XOM** | [0000034088-26-000045](https://www.sec.gov/Archives/edgar/data/34088/000003408826000045/xom-20251231.htm) | `R3` (IS), `R5` (BS), `R7` (CF), `R24` (`$1.2B` R&D), `R90–R92` (Leases incl. `$3.8B` Uncommenced), `R109` (`$1,752M` Cash / `$1,534M` Cap Int.), `R110` (`$1.0B` SBC) |
| **DAL** | [0000027904-26-000013](https://www.sec.gov/Archives/edgar/data/27904/000002790426000013/dal-20251231.htm) | `R3` (BS), `R5` (IS), `R7` (CF), `R66–R70` (Leases incl. `$3,343M` Variable Lease Cost), `R88` (`$313M` SBC) |
| **INTC** | [0000050863-26-000011](https://www.sec.gov/Archives/edgar/data/50863/000005086326000011/intc-20251227.htm) | `R3` (IS), `R4` (BS), `R7` (CF), `R66` (`$16.1B` Gov Grants & `$5.7B` Commerce Proceeds), `R68` (`$5,553M` Altera, `-$1,796M` Escrowed Shares, `$1,200M` Cap Int.), `R93–R94` (Leases) |

### 7.2 Secondary Primary-Data Endpoints & Verification Protocol
- **SEC XBRL Multi-Year R&D History**: `https://data.sec.gov/api/xbrl/companyfacts/CIK{cik10}.json` (10-K `ResearchAndDevelopmentExpense` and `ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost` annual facts, FY2015–FY2026).
- **60-Month Adjusted-Close Market Returns**: `https://query1.finance.yahoo.com/v8/finance/chart/{TICKER}?interval=1mo&range=6y` (pulled `2026-12-19`; exact 60 completed monthly return intervals `2021-11` through `2026-11`).
- **Curriculum Overlap Verification**: Full regex scan across all 7 repository lesson datasets (`content/sessions/track_1_accounting.json` through `content/sessions/track_7_corporate_life_cycle.json`).
- **Deterministic Math Engine**: All accounting ratios, R&D capitalization tables, and operating-lease PV/amortization/EBIT outputs were computed directly via `core/finance/adjustments.py` with zero hand/LLM arithmetic.
