# `labs/`: the practice labs

After some lessons, a learner can try what they learned on a real company. They pick one of eight, go through three steps that work like a lesson's, and make a decision that nobody marks. Learners see it called "Practice". It's extra: no lesson ever waits for one.

Two are built. "Follow the cash" (`lab.1_1`) comes after lesson 1_04a and asks whether a company's profit is real. "Lend or own" (`lab.1_2`) comes after 1_06a and asks whether you'd lend to a company or own it. `core/lab_milestones.py` lists them, with fifteen more that are only planned.

## Where a lab comes from

| Part | Lives in |
| --- | --- |
| The figures, as filed | `content/datasets/real_world_lab_library.json` |
| The words | `content/labs/follow_the_cash.json` and `content/labs/lend_or_own.json`. `content/labs/companies.json` has what people call each company |
| The pictures and questions | `cash_lab.py` and `lend_lab.py` put figures and words together as lesson steps |

`scripts/publish_labs.py` builds every lab for every company, checks each one with the rules lessons follow, and writes the website's copies to `web/src/generated/labs/`. So the pages ship with the website, and opening one never waits for this package.

A figure in the words is always a hole, such as `{cash_in|$big}`. `figures.py` fills it from the filing. A test fails if anyone types a real amount by hand, or if a picture stops agreeing with the checked sums in `core/finance/`.

## What the page can do

| Call | What happens | File |
| --- | --- | --- |
| `GET /api/labs/{lab}` | Reads what they decided about each company, and the talk they had. No writes. | `service.py` → `view` |
| `PUT …/decision` | Saves a decision, which finishes the lab. Safe to repeat. A new one about the same company replaces the old one. | `service.py` → `decide` |
| `POST …/ask` | Streams one reply from the tutor, about a step or about the decision. | `service.py` → `prepare_ask`, then `classroom/stream.py` |
| `GET /api/labs/briefs` | Every decision this learner saved, for **Notebook** (**Worth Another Look** disclosures). | `persistence/lab_repo.py` |

The HTTP side is `api/labs.py`. Steps, answers and picture positions stay on the learner's device.

## Rules that must stay true

- **A lab opens with the lesson before it, and never holds one back.** Finishing the last lesson of a course opens the next course (`core/progression.py`).
- **Finished stays finished.** Decisions saved by the first version are still read, shown and counted. The values of the choices (`Cash-Backed`, `Pass` and so on) are in the database, so their words may change and they may not.
- **Every figure is the filed one.** Where we split or add something ourselves, the notes for the tutor say so.
- **No answer to the decision is right.** Each choice gets a reply that says what speaks for it and what speaks against it.
- **Their own words always get an answer.** If the tutor is away, the lab has one written in advance (`away` in the words file).
- **No advice to buy or sell anything.** The tutor's card in `talk.py` says so.
- **The filings are never indexed for search.** A test checks what the search pipeline picks up.

## The tutor

It is the lessons' tutor. `LabService` gives `classroom/stream.py` the same things a lesson does: `prepare_ask`, `search`, `tutor_deps` and `finalize_ask`. What differs is the page it is told about, which `talk.py` writes: the company, the three steps, and on the last page what the learner found and decided, with `allow_breakdown=False` (Tutor Breakdown widgets are disabled across all Real-World Lab steps). The talk is kept with the lab, in a corner of `lab_sessions`, and doesn't mix with the lesson's.

## Which file to edit

| To change | Edit |
| --- | --- |
| Any sentence of a lab | `content/labs/`, then run `scripts/publish_labs.py` |
| A picture, or which figures it shows | `cash_lab.py` or `lend_lab.py`, then run `scripts/publish_labs.py` |
| The names figures go by in the words | `figures.py` |
| Pieces both labs use: replies to a decision, the recap, the lines to look for in the report, the tutor's notes | `parts.py` |
| What a lab consists of | `practice.py`, then run `scripts/publish_labs.py` and `scripts/generate_ts_types.py` |
| Which labs exist | `builder.py`, and switch it on in `core/lab_milestones.py` |
| What is saved, or who may open a lab | `service.py`, `persistence/lab_repo.py` |
| What the tutor knows about a lab | `talk.py` |
| Request and response shapes | `models.py`, then run `scripts/generate_ts_types.py` |
| Loading and checking the figures | `library.py`, `library_models.py`, and pure models in `core/domain/filings.py` (re-exported by `filing_models.py`) |

## Boundaries

`labs/` never imports `assessment/`, FastAPI, Pinecone or a provider SDK. It uses `classroom/` for the tutor, which reaches the model and search through ports. `classroom/` and `assessment/` never import `labs/`.
