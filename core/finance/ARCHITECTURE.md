# `core/finance/`: the sums for real money

Plain functions: numbers in, numbers out. No number a learner reads is ever worked out by an AI model. The sums inside a lesson's picture live elsewhere, in `core/scene/`.

## Files

| File | What it works out | Who uses it |
| --- | --- | --- |
| `tvm_bonds.py` | What a yearly row of payments is worth today, and what a bond is worth | The tutor's calculator, `classroom/maths.py` |
| `wacc.py` | What the owners of a business want back each year, and that mixed with what its lenders charge | The tutor's calculator |
| `guards.py` | What those two refuse: a number that isn't one, and an answer too big to write down | |
| `lab_checks.py` | "Follow the cash": how much of the profit arrived as cash, what was left after equipment, and what went to the owners | `labs/library.py` |
| `lab_screen.py` | "Lend or own": what a company earns on its money, what it owes with its leases counted, and whether it could still pay interest after sales fall | `labs/library.py` |
| `adjustments.py` | The professor's corrections to reported figures: research as something a company owns, leases as debt, and the ratios after both | `lab_screen.py` |
| `revenue_stress.py` | What a drop in sales does to profit when some costs stay | `lab_screen.py` |
| `__init__.py` | Offers all of the above from one place | |

## Which file to edit

| To change | Edit |
| --- | --- |
| A bond, the cost of equity or the cost of capital in a tutor's reply | `tvm_bonds.py` or `wacc.py`. What the tutor may type is in `classroom/maths.py`. |
| What a practice lab is checked against | `lab_checks.py` or `lab_screen.py`, then run `scripts/publish_labs.py` |
| How research or leases are counted | `adjustments.py` |

Then run `uv run pytest tests/test_finance.py tests/test_finance_class1.py tests/test_finance_parity.py tests/test_classroom_tutor.py`.

## Rules that must stay true

- **Only Python's own library.** `tests/test_boundaries.py` checks.
- **Percents are whole numbers.** `4.5` means 4.5%, and the name ends in `_pct`. The one exception is `tax_rate`, where `0.25` is 25%.
- **A sum that can't be done is an error, never a guess.** Infinity, a rate of -100% or a bond of 101 years raises `ValueError` or `OverflowError`. The tutor's calculator turns both into "leave the number out".
- **No lease is counted twice.** With `post_asc842=True`, a lease already among the debts isn't added again, and one that hasn't started yet is only mentioned.
- **The website agrees.** `/value` and `/value/full` do their sums in the browser. `tests/fixtures/finance_golden.json` holds a few of them with their answers: `tests/test_finance_parity.py` checks those answers here, and `web/src/lib/finance/parity.test.ts` there. The rest of the ten-year model is checked against the professor's own spreadsheet.
