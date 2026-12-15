"""Verified real-company financial statements from Damodaran's Accounting 101 slides plus
world-personalized illustrative 3-statement scenarios computed strictly via ``math_engine``.

Sources (verified from ``assets/01-Accounting-101/slides/session{2A,3A,4A}_assets/``):
  - Peloton Interactive, Inc. (2019 IPO Prospectus, FY ended June 30, 2017–2019, $ millions)
  - Netflix, Inc. (2019 Annual Filing, FY ended December 31, 2017–2019, $ thousands)
  - The Coca-Cola Company (2019 Annual Filing, FY ended December 31, 2017–2019, $ millions)
"""

from __future__ import annotations

from typing import Any

from ragbot.finance.math_engine import compute_statement_scenario

_WORLD_CONFIG: dict[str, dict[str, Any]] = {
    "clinic": {
        "name": "a neighborhood clinic",
        "revenue_label": "Patient services delivered",
        "cogs_label": "Clinical supplies used",
        "ar_label": "Amounts patients or insurers still owe",
        "inv_label": "Unused clinical supplies",
        "ppe_label": "Exam tables and diagnostic equipment",
        "rev_scale": 1.0,
    },
    "coffee": {
        "name": "Morning Roast Coffee Shop",
        "revenue_label": "Coffee & pastry sales",
        "cogs_label": "Beans, milk & cups (COGS)",
        "ar_label": "Corporate catering tabs (Accounts Receivable)",
        "inv_label": "Coffee beans & supplies (Inventory)",
        "ppe_label": "Espresso machines & counters (PP&E)",
        "rev_scale": 1.0,
    },
    "bike": {
        "name": "Spoke & Wheel Bike Repair Shop",
        "revenue_label": "Tune-ups & bike sales",
        "cogs_label": "Frames, tires & parts (COGS)",
        "ar_label": "Unpaid fleet service invoices (Accounts Receivable)",
        "inv_label": "Bikes & spare parts (Inventory)",
        "ppe_label": "Repair lifts & shop tools (PP&E)",
        "rev_scale": 1.25,
    },
    "tech": {
        "name": "BrightCloud Software Startup",
        "revenue_label": "Delivered subscription sales",
        "cogs_label": "Cloud hosting & support (Cost of revenue)",
        "ar_label": "Unpaid enterprise invoices (Accounts Receivable)",
        "inv_label": "Prepaid hardware kits (Inventory)",
        "ppe_label": "Servers & laptops (PP&E)",
        "rev_scale": 2.0,
    },
    "retail": {
        "name": "Cornerstone Neighborhood Goods",
        "revenue_label": "Merchandise sales",
        "cogs_label": "Wholesale goods sold (COGS)",
        "ar_label": "Unpaid local business orders (Accounts Receivable)",
        "inv_label": "Store shelf inventory (Inventory)",
        "ppe_label": "Fixtures & register gear (PP&E)",
        "rev_scale": 1.5,
    },
}


def _world_profile(world_context: str) -> dict[str, Any]:
    lower = world_context.lower()
    for key, profile in _WORLD_CONFIG.items():
        if key in lower:
            return profile
    custom_name = "" if lower.strip() == "everyday business" else world_context.strip().title()
    return {
        "name": f"{custom_name} Example Co." if custom_name else "Hearthstone Neighborhood Bakery",
        "revenue_label": "Delivered customer sales (Revenue)",
        "cogs_label": "Ingredients & direct making cost (Cost of goods sold)",
        "ar_label": "Unpaid customer tabs (Accounts receivable)",
        "inv_label": "Unsold stock & ingredients (Inventory)",
        "ppe_label": "Ovens & long-lasting equipment (PP&E)",
        "rev_scale": 1.0,
    }


def _cocacola_income_section(*, editable_gross: bool = False) -> dict[str, Any]:
    return {
        "id": "income_statement",
        "label": "Income Statement",
        "periods": ["2017", "2018", "2019"],
        "rows": [
            {
                "key": "revenues",
                "label": "Net Operating Revenues",
                "values": [36212.0, 34300.0, 37266.0],
                "role": "line",
                "plainMeaning": "Total money earned from beverages and concentrates delivered to customers.",
            },
            {
                "key": "cogs",
                "label": "Cost of goods sold",
                "values": [13721.0, 13067.0, 14619.0],
                "role": "line",
                "indent": 1,
                "plainMeaning": "Direct cost of sweeteners, bottling concentrate, packaging, and plants.",
            },
            {
                "key": "gross_profit",
                "label": "Gross Profit",
                "values": [22491.0, 21233.0, 22647.0],
                "role": "subtotal",
                "plainMeaning": "Revenues minus Cost of goods sold before running offices and marketing.",
                **({"editableIndices": [2]} if editable_gross else {}),
            },
            {
                "key": "sga",
                "label": "Selling, general & administrative (Operating expense)",
                "values": [12834.0, 11002.0, 12103.0],
                "role": "line",
                "indent": 1,
                "plainMeaning": "Advertising, distribution overhead, and staff running Coca-Cola day to day.",
            },
            {
                "key": "other_op",
                "label": "Other operating charges",
                "values": [1902.0, 1079.0, 458.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "operating_income",
                "label": "Operating Income",
                "values": [7755.0, 9152.0, 10086.0],
                "role": "subtotal",
                "plainMeaning": "Core business profit before counting interest or income taxes.",
            },
            {
                "key": "interest_income",
                "label": "Interest income",
                "values": [679.0, 689.0, 563.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "interest_expense",
                "label": "Interest expense",
                "values": [853.0, 950.0, 946.0],
                "role": "line",
                "indent": 1,
                "plainMeaning": "Interest owed on loans and bonds (a financing expense).",
            },
            {
                "key": "equity_income",
                "label": "Equity income (loss) — net",
                "values": [1072.0, 1008.0, 1049.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "other_income",
                "label": "Other income (loss) — net",
                "values": [-1763.0, -1674.0, 34.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "pretax_income",
                "label": "Income before income taxes",
                "values": [6890.0, 8225.0, 10786.0],
                "role": "subtotal",
            },
            {
                "key": "income_taxes",
                "label": "Income taxes",
                "values": [5607.0, 1749.0, 1801.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "net_income",
                "label": "Consolidated Net Income",
                "values": [1283.0, 6476.0, 8985.0],
                "role": "total",
                "plainMeaning": "Final profit after all operating expenses, financing costs, and taxes.",
            },
        ],
    }


def _cocacola_balance_section(*, editable_equity: bool = False, pre_goodwill: bool = False) -> dict[str, Any]:
    long_term_brand_rows = (
        [
            {
                "key": "acq_brand_assets",
                "label": "Long-term brand, license & acquisition assets",
                "values": [21587.0, 26766.0],
                "role": "line",
                "indent": 1,
                "plainMeaning": "Trademarks, franchise rights, and acquired business premiums amortized or held long term.",
            }
        ]
        if pre_goodwill
        else [
            {
                "key": "trademarks",
                "label": "Trademarks & bottlers' franchise rights",
                "values": [6733.0, 9375.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "goodwill",
                "label": "Goodwill",
                "values": [14109.0, 16764.0],
                "role": "line",
                "indent": 1,
                "plainMeaning": "Accounting plug created only when Coca-Cola bought other businesses for more than fair net asset value.",
            },
            {
                "key": "other_intangibles",
                "label": "Other intangible assets",
                "values": [745.0, 627.0],
                "role": "line",
                "indent": 1,
            },
        ]
    )
    return {
        "id": "balance_sheet",
        "label": "Balance Sheet",
        "periods": ["Dec 31, 2018", "Dec 31, 2019"],
        "rows": [
            {"key": "h_assets", "label": "ASSETS", "values": [None, None], "role": "header"},
            {
                "key": "cash_st_inv",
                "label": "Cash & short-term investments",
                "values": [11102.0, 7947.0],
                "role": "line",
                "indent": 1,
                "plainMeaning": "Cash in the bank ($6,480M in 2019) plus $1,467M of short-term deposits.",
            },
            {
                "key": "mkt_sec",
                "label": "Marketable securities",
                "values": [5013.0, 3228.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "accounts_receivable",
                "label": "Trade accounts receivable",
                "values": [3685.0, 3971.0],
                "role": "line",
                "indent": 1,
            },
            {"key": "inventory", "label": "Inventories", "values": [3071.0, 3379.0], "role": "line", "indent": 1},
            {
                "key": "prepaid",
                "label": "Prepaid expenses and other assets",
                "values": [2059.0, 1886.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "current_assets",
                "label": "Total Current Assets",
                "values": [24930.0, 20411.0],
                "role": "subtotal",
                "plainMeaning": "Cash and short-term resources expected to turn into cash within one year.",
            },
            {
                "key": "eq_method",
                "label": "Equity method investments",
                "values": [19412.0, 19025.0],
                "role": "line",
                "indent": 1,
            },
            {"key": "other_inv", "label": "Other investments", "values": [867.0, 854.0], "role": "line", "indent": 1},
            {
                "key": "other_assets",
                "label": "Other assets & deferred tax assets",
                "values": [6822.0, 8487.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "ppe_net",
                "label": "Property, plant and equipment — net",
                "values": [9598.0, 10838.0],
                "role": "line",
                "indent": 1,
            },
            *long_term_brand_rows,
            {"key": "total_assets", "label": "Total Assets", "values": [83216.0, 86381.0], "role": "total"},
            {"key": "h_le", "label": "LIABILITIES & EQUITY", "values": [None, None], "role": "header"},
            {
                "key": "ap_accrued",
                "label": "Accounts payable and accrued expenses",
                "values": [9533.0, 11312.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "st_debt",
                "label": "Loans, notes payable & current debt",
                "values": [18838.0, 15247.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "accrued_taxes",
                "label": "Accrued income taxes",
                "values": [411.0, 414.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "current_liabilities",
                "label": "Total Current Liabilities",
                "values": [28782.0, 26973.0],
                "role": "subtotal",
            },
            {"key": "lt_debt", "label": "Long-term debt", "values": [25376.0, 27516.0], "role": "line", "indent": 1},
            {
                "key": "other_lt_liab",
                "label": "Other liabilities & deferred income taxes",
                "values": [10000.0, 10794.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "total_liabilities",
                "label": "Total Liabilities",
                "values": [64158.0, 65283.0],
                "role": "subtotal",
            },
            {
                "key": "total_equity",
                "label": "Total Equity (incl. noncontrolling interests)",
                "values": [19058.0, 21098.0],
                "role": "subtotal",
                "plainMeaning": "Assets minus Liabilities = $86,381M - $65,283M = $21,098M in 2019.",
                **({"editableIndices": [1]} if editable_equity else {}),
            },
            {
                "key": "total_liabilities_and_equity",
                "label": "Total Liabilities & Equity",
                "values": [83216.0, 86381.0],
                "role": "total",
            },
        ],
    }


def _cocacola_cash_flow_section(*, editable_ending_change: bool = False, pre_sbc: bool = False) -> dict[str, Any]:
    return {
        "id": "cash_flow",
        "label": "Cash Flow Statement",
        "periods": ["2017", "2018", "2019"],
        "rows": [
            {
                "key": "net_income",
                "label": "Consolidated Net Income",
                "values": [1283.0, 6476.0, 8985.0],
                "role": "line",
            },
            {
                "key": "da",
                "label": "Depreciation and amortization",
                "values": [1260.0, 1086.0, 1365.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "sbc",
                "label": "Employee share awards added back (non-cash)" if pre_sbc else "Stock-based compensation",
                "values": [219.0, 225.0, 201.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "operating_cash_flow",
                "label": "Net cash provided by operating activities",
                "values": [7041.0, 7627.0, 10471.0],
                "role": "subtotal",
                "plainMeaning": "Actual cash brought in by selling drinks and paying suppliers/staff.",
            },
            {
                "key": "capex",
                "label": "Purchases of PP&E (CapEx)",
                "values": [-1750.0, -1548.0, -2054.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "investing_cash_flow",
                "label": "Net cash provided by (used in) investing activities",
                "values": [-2312.0, 5927.0, -3976.0],
                "role": "subtotal",
            },
            {
                "key": "dividends",
                "label": "Dividends paid",
                "values": [-6320.0, -6644.0, -6845.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "buybacks",
                "label": "Purchases of treasury stock (buybacks)",
                "values": [-3682.0, -1912.0, -1103.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "financing_cash_flow",
                "label": "Net cash used in financing activities",
                "values": [-7447.0, -10347.0, -9004.0],
                "role": "subtotal",
            },
            {
                "key": "fx",
                "label": "Effect of exchange rate changes on cash",
                "values": [241.0, -262.0, -72.0],
                "role": "line",
                "indent": 1,
            },
            {
                "key": "change_in_cash",
                "label": "Net change in cash & restricted cash",
                "values": [-2477.0, 2945.0, -2581.0],
                "role": "total",
                "plainMeaning": "Operating ($10,471M) + Investing (-$3,976M) + Financing (-$9,004M) + FX (-$72M) = -$2,581M.",
                **({"editableIndices": [2]} if editable_ending_change else {}),
            },
        ],
    }


def real_statement_for_step(step_id: str) -> dict[str, Any] | None:
    """Return an authentic Peloton, Netflix, or Coca-Cola ``FinancialStatementViewer`` payload per step."""
    # Lesson 1 Step 4: early-beginner Coca-Cola scorecard introducing Cash Flow Statement ONLY.
    # Avoids unintroduced terms (COGS, Gross Profit, Net Income, Goodwill, CapEx, Operating Cash Flow).
    if step_id == "acc-01-financial-statements-overview--s4":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "The Coca-Cola Company",
            "filingBadge": "Coca-Cola 2019 Annual Filing (Simplified Core Lines)",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "spot_item",
            "prompt": "Click Total Assets in 2019 on Coca-Cola's Balance Sheet to confirm what the company owned on December 31, 2019.",
            "hint": "Switch to the Balance Sheet tab (or look at the total Assets line for Dec 31, 2019).",
            "targetRowKey": "total_assets",
            "explanation": "On Dec 31, 2019, Coca-Cola owned $86,381M in Total Assets, balanced by $65,283M in Liabilities and $21,098M in Equity.",
            "statements": [
                {
                    "id": "balance_sheet",
                    "label": "Balance Sheet",
                    "periods": ["2018", "2019"],
                    "rows": [
                        {
                            "key": "cash",
                            "label": "Cash in bank & short-term deposits",
                            "values": [11102.0, 7947.0],
                            "role": "line",
                        },
                        {
                            "key": "other_assets",
                            "label": "Other resources owned (stores, bottles, machines)",
                            "values": [72114.0, 78434.0],
                            "role": "line",
                        },
                        {"key": "total_assets", "label": "Total Assets", "values": [83216.0, 86381.0], "role": "total"},
                        {
                            "key": "total_liabilities",
                            "label": "Total Liabilities",
                            "values": [64158.0, 65283.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "total_equity",
                            "label": "Total Equity",
                            "values": [19058.0, 21098.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "total_liabilities_and_equity",
                            "label": "Total Liabilities & Equity",
                            "values": [83216.0, 86381.0],
                            "role": "total",
                        },
                    ],
                },
                {
                    "id": "income_statement",
                    "label": "Income Statement",
                    "periods": ["2018", "2019"],
                    "rows": [
                        {"key": "revenues", "label": "Revenues", "values": [34300.0, 37266.0], "role": "line"},
                        {
                            "key": "all_costs",
                            "label": "All business Expenses & taxes",
                            "values": [27824.0, 28281.0],
                            "role": "line",
                        },
                        {"key": "profit", "label": "Profit for the year", "values": [6476.0, 8985.0], "role": "total"},
                    ],
                },
                {
                    "id": "cash_flow",
                    "label": "Cash Flow Statement",
                    "periods": ["2018", "2019"],
                    "rows": [
                        {
                            "key": "cash_from_selling",
                            "label": "Cash flowing in from selling drinks",
                            "values": [7627.0, 10471.0],
                            "role": "line",
                        },
                        {
                            "key": "cash_investing",
                            "label": "Cash spent/received buying business gear",
                            "values": [5927.0, -3976.0],
                            "role": "line",
                        },
                        {
                            "key": "cash_financing",
                            "label": "Cash moving to lenders & owners",
                            "values": [-10347.0, -9004.0],
                            "role": "line",
                        },
                        {
                            "key": "change_in_cash",
                            "label": "Change in bank cash (incl. currency shift)",
                            "values": [2945.0, -2581.0],
                            "role": "total",
                        },
                    ],
                },
            ],
        }

    # Lesson 2 Step 4: Netflix 2019 Profit vs Cash gap (only uses Revenue, Expense, Profit, Deferred Revenue, Cash)
    if step_id == "acc-02-cash-vs-profit--s4":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Netflix, Inc.",
            "filingBadge": "Netflix 2019 Annual Filing (FY17–FY19)",
            "isIllustrative": False,
            "unitLabel": "$ in thousands",
            "mode": "spot_item",
            "prompt": "Netflix reported $1,866,916K in accounting profit in 2019. Click the line showing how much cash its streaming operations actually brought in or burned.",
            "hint": "Compare the bottom profit line on the Income Statement with the cash collected/spent line on the Cash Flow Summary tab.",
            "targetRowKey": "cash_ops",
            "misconceptionTag": "profit_equals_cash",
            "explanation": "Netflix's accounting spread show-production costs across future years, creating $1.87B of profit—even while Netflix actually paid $2.89B more cash up front to film new shows than subscribers paid in during 2019.",
            "statements": [
                {
                    "id": "cash_flow",
                    "label": "Cash Flow Summary",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "profit",
                            "label": "Accounting Profit reported",
                            "values": [558929.0, 1211242.0, 1866916.0],
                            "role": "line",
                        },
                        {
                            "key": "additions",
                            "label": "Cash spent producing new shows up front",
                            "values": [-9805763.0, -13043437.0, -13916683.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "spread_cost",
                            "label": "Prior show costs spread into Expenses this year",
                            "values": [6197817.0, 7532088.0, 9216247.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "cash_ops",
                            "label": "Actual cash generated (burned) running streaming",
                            "values": [-1785948.0, -2680479.0, -2887322.0],
                            "role": "total",
                            "plainMeaning": "Cash spent making new shows exceeded the non-cash show expense, turning accounting profit into -$2.89B real cash burn.",
                        },
                    ],
                },
                {
                    "id": "income",
                    "label": "Income Statement (Highlights)",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "revenues",
                            "label": "Revenues",
                            "values": [11692713.0, 15794341.0, 20156447.0],
                            "role": "line",
                        },
                        {
                            "key": "expenses",
                            "label": "Total Expenses & taxes",
                            "values": [11133784.0, 14583099.0, 18289531.0],
                            "role": "line",
                        },
                        {
                            "key": "profit",
                            "label": "Accounting Profit",
                            "values": [558929.0, 1211242.0, 1866916.0],
                            "role": "total",
                        },
                    ],
                },
            ],
        }

    # Lesson 3 Step 1: Peloton 2019 Prospectus Gross Profit fill_in
    if step_id == "acc-03-income-statement--s1":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Peloton Interactive, Inc.",
            "filingBadge": "Peloton 2019 IPO Prospectus (FY17–FY19)",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "fill_in",
            "prompt": "Compute Peloton's 2019 Gross Profit ($M) from Total Revenue ($915.0M) minus Total Cost of Revenue ($531.4M).",
            "hint": "Gross Profit = Total Revenue ($915.0M) - Total Cost of Revenue ($531.4M).",
            "explanation": "Peloton's 2019 Gross Profit was $383.6M (a 41.9% gross margin), before subtracting product development, marketing, and overhead.",
            "statements": [
                {
                    "id": "peloton_is",
                    "label": "Income Statement",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "cf_rev",
                            "label": "Connected Fitness Products Revenue",
                            "values": [183.5, 348.6, 719.2],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "sub_rev",
                            "label": "Subscription Revenue",
                            "values": [32.5, 80.3, 181.1],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "other_rev",
                            "label": "Other Revenue",
                            "values": [2.6, 6.2, 14.7],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "total_revenue",
                            "label": "Total Revenue",
                            "values": [218.6, 435.0, 915.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "total_cogs",
                            "label": "Total Cost of Revenue (COGS)",
                            "values": [144.7, 245.4, 531.4],
                            "role": "line",
                        },
                        {
                            "key": "gross_profit",
                            "label": "Total Gross Profit",
                            "values": [73.9, 189.6, 383.6],
                            "role": "total",
                            "editableIndices": [2],
                            "plainMeaning": "Money left from bike and subscription sales after paying direct manufacturing and streaming delivery costs.",
                        },
                    ],
                }
            ],
        }

    # Lesson 3 Step 3: Coca-Cola full Income Statement (Operating Profit vs Interest vs Net Income)
    if step_id == "acc-03-income-statement--s3":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "The Coca-Cola Company",
            "filingBadge": "Coca-Cola 2019 Annual Filing (FY17–FY19)",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "spot_item",
            "prompt": "Click Coca-Cola's Interest expense line—notice where financing costs sit relative to Operating Income.",
            "hint": "Look right below Operating Income (Core business profit) before income taxes.",
            "targetRowKey": "interest_expense",
            "explanation": "Interest expense ($946M in 2019) sits below Operating Income ($10,086M) because borrowing choices are financing decisions, separate from selling drinks.",
            "statements": [_cocacola_income_section()],
        }

    # Lesson 4 Step 1: Coca-Cola Balance Sheet identity fill_in
    if step_id == "acc-04-balance-sheet--s1":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "The Coca-Cola Company",
            "filingBadge": "Coca-Cola 2019 Annual Filing",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "fill_in",
            "prompt": "Verify the Balance Sheet equation in 2019: Total Assets are $86,381M and Total Liabilities are $65,283M. Fill in Total Equity ($M).",
            "hint": "Total Equity = Total Assets ($86,381M) - Total Liabilities ($65,283M).",
            "explanation": "Total Assets ($86,381M) - Total Liabilities ($65,283M) = $21,098M Total Equity, keeping both sides balanced to the dollar.",
            "statements": [_cocacola_balance_section(editable_equity=True, pre_goodwill=True)],
        }

    # Lesson 4 Step 4: Peloton Negative Book Equity spot_item
    if step_id == "acc-04-balance-sheet--s4":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Peloton Interactive, Inc.",
            "filingBadge": "Peloton 2019 IPO Prospectus (FY18–FY19)",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "spot_item",
            "prompt": "Spot Peloton's negative Total Stockholders' Deficit (Book Equity) in 2019—why can equity on paper be negative before an IPO?",
            "hint": "Look near the bottom of Peloton's Balance Sheet above Total Liabilities, Mezzanine & Stockholders' Deficit.",
            "targetRowKey": "book_equity",
            "misconceptionTag": "book_equity_is_market_worth",
            "explanation": "Cumulative losses (-$629.5M Retained Earnings / Accumulated Deficit) pushed Peloton's book equity to -$538.6M in 2019, even while investors valued Peloton in the billions at its IPO.",
            "statements": [
                {
                    "id": "peloton_bs",
                    "label": "Balance Sheet",
                    "periods": ["June 30, 2018", "June 30, 2019"],
                    "rows": [
                        {
                            "key": "cash",
                            "label": "Cash & Marketable Securities",
                            "values": [150.6, 378.1],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "ar_inv",
                            "label": "Accounts Receivable, Inventory & Other CA",
                            "values": [53.2, 203.6],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "current_assets",
                            "label": "Total Current Assets",
                            "values": [203.8, 581.7],
                            "role": "subtotal",
                        },
                        {
                            "key": "ppe_net",
                            "label": "PP&E & Long-Term Assets",
                            "values": [67.4, 282.8],
                            "role": "line",
                            "indent": 1,
                        },
                        {"key": "total_assets", "label": "Total Assets", "values": [271.2, 864.5], "role": "total"},
                        {
                            "key": "current_liabilities",
                            "label": "Total Current Liabilities",
                            "values": [170.2, 290.8],
                            "role": "subtotal",
                        },
                        {
                            "key": "lt_liab",
                            "label": "Build-to-suit & deferred rent liabilities",
                            "values": [10.4, 170.8],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "total_liabilities",
                            "label": "Total Liabilities",
                            "values": [180.5, 462.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "mezzanine",
                            "label": "Redeemable convertible preferred stock",
                            "values": [406.3, 941.1],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "book_equity",
                            "label": "Total Stockholders' Deficit (Book Equity)",
                            "values": [-315.6, -538.6],
                            "role": "subtotal",
                            "plainMeaning": "Accumulated historical losses pulled Book Equity negative on paper while the business kept growing.",
                        },
                        {
                            "key": "total_liabilities_and_equity",
                            "label": "Total Liabilities & Equity",
                            "values": [271.2, 864.5],
                            "role": "total",
                        },
                    ],
                }
            ],
        }

    # Lesson 5 Step 2: Netflix Operating Cash Flow & CapEx spot_item
    if step_id == "acc-05-cash-flow-statement--s2":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Netflix, Inc.",
            "filingBadge": "Netflix 2019 Annual Filing (FY17–FY19)",
            "isIllustrative": False,
            "unitLabel": "$ in thousands",
            "mode": "spot_item",
            "prompt": "Find Netflix's 2019 Net Cash Used in Operating Activities—why did Netflix borrow $4.47B in Financing Cash Flow?",
            "hint": "Check the Operating Cash Flow subtotal just above Investing Cash Flows.",
            "targetRowKey": "operating_cash_flow",
            "explanation": "Netflix burned -$2,887,322K in Operating Cash Flow plus -$253,035K in new equipment (-$3,140,357K cash shortfall), so it issued $4,469,306K of new debt to fund growth and build cash.",
            "statements": [
                {
                    "id": "netflix_cfs",
                    "label": "Cash Flow Statement",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "net_income",
                            "label": "Net Income",
                            "values": [558929.0, 1211242.0, 1866916.0],
                            "role": "line",
                        },
                        {
                            "key": "additions",
                            "label": "Additions to streaming content assets",
                            "values": [-9805763.0, -13043437.0, -13916683.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "amort",
                            "label": "Amortization of streaming content assets",
                            "values": [6197817.0, 7532088.0, 9216247.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "operating_cash_flow",
                            "label": "Operating Cash Flow",
                            "values": [-1785948.0, -2680479.0, -2887322.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "capex",
                            "label": "Purchases of PP&E (CapEx)",
                            "values": [-173302.0, -173946.0, -253035.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "investing_cash_flow",
                            "label": "Investing Cash Flow",
                            "values": [34329.0, -339120.0, -387064.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "debt_issued",
                            "label": "Proceeds from issuance of debt",
                            "values": [3020510.0, 3961852.0, 4469306.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "financing_cash_flow",
                            "label": "Cash raised from lenders & investors",
                            "values": [3076990.0, 4048527.0, 4505662.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "change_in_cash",
                            "label": "Net change in cash",
                            "values": [1355219.0, 989246.0, 1231745.0],
                            "role": "total",
                        },
                    ],
                }
            ],
        }

    # Lesson 6 Step 2: Coca-Cola 3-statement Cash Change bridge fill_in
    if step_id == "acc-06-how-statements-connect--s2":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "The Coca-Cola Company",
            "filingBadge": "Coca-Cola 2019 Annual Filing",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "fill_in",
            "prompt": "Add Coca-Cola's 2019 Operating ($10,471M), Investing (-$3,976M), Financing (-$9,004M), and FX (-$72M) cash flows to fill in Net Change in Cash ($M).",
            "hint": "Sum CFO (10,471) + CFI (-3,976) + CFF (-9,004) + FX (-72).",
            "explanation": "10,471 - 3,976 - 9,004 - 72 = -$2,581M, which matches the exact drop in Coca-Cola's Balance Sheet cash!",
            "statements": [
                _cocacola_cash_flow_section(editable_ending_change=True, pre_sbc=True),
                _cocacola_balance_section(),
                _cocacola_income_section(),
            ],
        }

    # Lesson 7 Step 4: Peloton SBC spot_item
    if step_id == "acc-07-fixing-accounting--s4":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Peloton Interactive, Inc.",
            "filingBadge": "Peloton 2019 IPO Prospectus (FY17–FY19)",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "spot_item",
            "prompt": "Find Peloton's Stock-based compensation add-back in 2019 ($89.5M)—why isn't adding back non-cash SBC 'free money' for shareholders?",
            "hint": "Look right under Depreciation and amortization inside Operating Cash Flows.",
            "targetRowKey": "sbc",
            "explanation": "Peloton added back $89.5M of Stock-based compensation because no cash left the bank, yet issuing shares dilutes existing owners.",
            "statements": [
                {
                    "id": "peloton_cfs",
                    "label": "Cash Flow Statement",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {"key": "net_income", "label": "Net loss", "values": [-71.1, -47.9, -195.6], "role": "line"},
                        {
                            "key": "da",
                            "label": "Depreciation and amortization",
                            "values": [3.7, 6.6, 21.7],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "sbc",
                            "label": "Stock-based compensation",
                            "values": [10.3, 8.5, 89.5],
                            "role": "line",
                            "indent": 1,
                            "plainMeaning": "Non-cash share awards added back to cash flow, yet real dilution for shareholders.",
                        },
                        {
                            "key": "operating_cash_flow",
                            "label": "Operating Cash Flow",
                            "values": [-18.6, 49.7, -108.6],
                            "role": "subtotal",
                        },
                        {
                            "key": "capex",
                            "label": "Capital expenditures (PP&E)",
                            "values": [-10.2, -28.0, -83.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "investing_cash_flow",
                            "label": "Investing Cash Flow",
                            "values": [-10.2, -56.7, -297.5],
                            "role": "subtotal",
                        },
                        {
                            "key": "financing_cash_flow",
                            "label": "Financing Cash Flow",
                            "values": [143.6, 3.1, 417.2],
                            "role": "subtotal",
                        },
                        {
                            "key": "change_in_cash",
                            "label": "Net change in cash",
                            "values": [114.8, -3.9, 11.3],
                            "role": "total",
                        },
                    ],
                }
            ],
        }

    # Lesson 8 Step 1: Coca-Cola Liquidity fill_in (Total Current Assets check)
    if step_id == "acc-08-ratios-and-real-filings--s1":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "The Coca-Cola Company",
            "filingBadge": "Coca-Cola 2019 Annual Filing",
            "isIllustrative": False,
            "unitLabel": "$ in millions",
            "mode": "fill_in",
            "prompt": "Check Coca-Cola's 2019 Balance Sheet: Current Assets are $20,411M vs. Current Liabilities of $26,973M. Compute the Current Ratio (divide Current Assets by Current Liabilities).",
            "hint": "20,411 / 26,973 = ~0.76 (enter Current Assets $20,411M first to verify the numerator or compute 20411 / 26973).",
            "explanation": "Coca-Cola's 2019 Current Ratio was $20,411M / $26,973M = 0.76x—tight short-term working capital funded smoothly by steady beverage cash flows.",
            "statements": [_cocacola_balance_section(editable_equity=True, pre_goodwill=True)],
        }

    # Lesson 8 Step 2: Netflix Solvency (Operating Income vs Interest Expense)
    if step_id == "acc-08-ratios-and-real-filings--s2":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Netflix, Inc.",
            "filingBadge": "Netflix 2019 Annual Filing",
            "isIllustrative": False,
            "unitLabel": "$ in thousands",
            "mode": "fill_in",
            "prompt": "Check Netflix's 2019 Solvency: Operating Income ($2,604,254K) vs. Interest Expense ($626,023K). Fill in Net Income after Pre-Tax $2,062,231K minus $195,315K taxes.",
            "hint": "Interest coverage = 2,604,254 / 626,023 = 4.16x. Net Income = 2,062,231 - 195,315.",
            "explanation": "Netflix earned 4.16x interest coverage ($2,604,254K EBIT / $626,023K interest) and $1,866,916K Net Income.",
            "statements": [
                {
                    "id": "netflix_is",
                    "label": "Income Statement",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "revenues",
                            "label": "Revenues",
                            "values": [11692713.0, 15794341.0, 20156447.0],
                            "role": "line",
                        },
                        {
                            "key": "cogs",
                            "label": "Cost of revenues",
                            "values": [8033000.0, 9967538.0, 12440213.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "operating_income",
                            "label": "Operating Income",
                            "values": [838679.0, 1605226.0, 2604254.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "interest_expense",
                            "label": "Interest expense",
                            "values": [238204.0, 420493.0, 626023.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "pretax",
                            "label": "Income before taxes",
                            "values": [485321.0, 1226458.0, 2062231.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "taxes",
                            "label": "Income taxes",
                            "values": [-73608.0, 15216.0, 195315.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "net_income",
                            "label": "Net Income",
                            "values": [558929.0, 1211242.0, 1866916.0],
                            "role": "total",
                            "editableIndices": [2],
                        },
                    ],
                }
            ],
        }

    # Lesson 8 Step 4: Capstone complete 3-statement Netflix filing
    if step_id == "acc-08-ratios-and-real-filings--s4":
        return {
            "component": "FinancialStatementViewer",
            "companyName": "Netflix, Inc.",
            "filingBadge": "Netflix 2019 Annual Filing — All 3 Statements",
            "isIllustrative": False,
            "unitLabel": "$ in thousands",
            "mode": "spot_item",
            "prompt": "Open all 3 Netflix tabs (Income, Balance Sheet, Cash Flows) and click Deferred Revenue on the Balance Sheet to see subscriber cash collected up front.",
            "hint": "Switch to the Balance Sheet tab and look under Current Liabilities.",
            "targetRowKey": "deferred_revenue",
            "explanation": "Netflix's 2019 Balance Sheet held $924,745K of Deferred Revenue (prepaid subscriptions), $24.5B of Content Assets, and $14.76B of Long-Term Debt.",
            "statements": [
                {
                    "id": "netflix_is_cap",
                    "label": "Income Statement",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "revenues",
                            "label": "Revenues",
                            "values": [11692713.0, 15794341.0, 20156447.0],
                            "role": "line",
                        },
                        {
                            "key": "operating_income",
                            "label": "Operating Income",
                            "values": [838679.0, 1605226.0, 2604254.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "net_income",
                            "label": "Net Income",
                            "values": [558929.0, 1211242.0, 1866916.0],
                            "role": "total",
                        },
                    ],
                },
                {
                    "id": "netflix_bs_cap",
                    "label": "Balance Sheet",
                    "periods": ["2018", "2019"],
                    "rows": [
                        {
                            "key": "cash",
                            "label": "Cash & equivalents",
                            "values": [3794483.0, 5018437.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "current_assets",
                            "label": "Total Current Assets",
                            "values": [9694135.0, 6178504.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "content_nca",
                            "label": "Non-current content assets, net",
                            "values": [14951141.0, 24504567.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "ppe_net",
                            "label": "PP&E & other non-current assets",
                            "values": [1329124.0, 3292641.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "total_assets",
                            "label": "Total Assets",
                            "values": [25974400.0, 33975712.0],
                            "role": "total",
                        },
                        {
                            "key": "deferred_revenue",
                            "label": "Deferred revenue",
                            "values": [760899.0, 924745.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "current_liabilities",
                            "label": "Total Current Liabilities",
                            "values": [6487320.0, 6855696.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "lt_debt",
                            "label": "Long-term debt & other liabilities",
                            "values": [14248315.0, 19537859.0],
                            "role": "line",
                            "indent": 1,
                        },
                        {
                            "key": "total_liabilities",
                            "label": "Total Liabilities",
                            "values": [20735635.0, 26393555.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "book_equity",
                            "label": "Total Stockholders' Equity",
                            "values": [5238765.0, 7582157.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "total_liabilities_and_equity",
                            "label": "Total Liabilities & Equity",
                            "values": [25974400.0, 33975712.0],
                            "role": "total",
                        },
                    ],
                },
                {
                    "id": "netflix_cfs_cap",
                    "label": "Cash Flow Statement",
                    "periods": ["2017", "2018", "2019"],
                    "rows": [
                        {
                            "key": "operating_cash_flow",
                            "label": "Operating Cash Flow",
                            "values": [-1785948.0, -2680479.0, -2887322.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "investing_cash_flow",
                            "label": "Investing Cash Flow",
                            "values": [34329.0, -339120.0, -387064.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "financing_cash_flow",
                            "label": "Cash raised from lenders & investors",
                            "values": [3076990.0, 4048527.0, 4505662.0],
                            "role": "subtotal",
                        },
                        {
                            "key": "change_in_cash",
                            "label": "Net change in cash",
                            "values": [1355219.0, 989246.0, 1231745.0],
                            "role": "total",
                        },
                    ],
                },
            ],
        }

    return None


def illustrative_business_statements(
    world_context: str = "",
    scenario_key: str = "credit_vs_cash",
) -> dict[str, Any]:
    """Generate a closed-loop illustrative 3-statement lab computed strictly by ``math_engine``."""
    profile = _world_profile(world_context)
    scale = float(profile["rev_scale"])
    revenue = round(120.0 * scale, 2)
    cogs = round(45.0 * scale, 2)
    sga = round(40.0 * scale, 2)
    dep = round(5.0 * scale, 2)
    ar = round(15.0 * scale, 2)
    inv = round(5.0 * scale, 2)
    upfront = round(8.0 * scale, 2)
    capex = round(18.0 * scale, 2)
    div = round(4.0 * scale, 2)
    beg_cash = round(25.0 * scale, 2)
    beg_ppe = round(50.0 * scale, 2)
    beg_debt = round(20.0 * scale, 2)
    beg_eq = round(55.0 * scale, 2)
    interest_exp = round(2.0 * scale, 2)
    tax_rate = 0.20

    snap = compute_statement_scenario(
        profile["name"],
        revenue=revenue,
        cogs=cogs,
        sga=sga,
        depreciation=dep,
        interest_expense=interest_exp,
        tax_rate=tax_rate,
        beginning_cash=beg_cash,
        beginning_ppe=beg_ppe,
        beginning_debt=beg_debt,
        beginning_equity=beg_eq,
        credit_sales_uncollected=ar,
        inventory_increase=inv,
        upfront_gift_cards_cash=upfront,
        capex=capex,
        dividends=div,
    )

    # Avoid using unintroduced terms like "Gross Profit", "Operating Income", "Net Income", "CFO", "CapEx"
    # in early Lesson 2 Step 3! Use plain descriptive labels alongside already-taught terms.
    early_mode = scenario_key == "acc2_gear"
    inc_rows = [
        {
            "key": "revenue",
            "label": profile["revenue_label"],
            "values": [snap.income_statement.revenue],
            "role": "line",
        },
        {
            "key": "cogs",
            "label": "Direct supplies used for items sold",
            "values": [snap.income_statement.cogs],
            "role": "line",
            "indent": 1,
        },
        {
            "key": "sga",
            "label": "Rent & day-to-day running expenses",
            "values": [snap.income_statement.sga],
            "role": "line",
            "indent": 1,
        },
        {
            "key": "depreciation",
            "label": "Depreciation (spread-out gear wear)",
            "values": [snap.income_statement.depreciation],
            "role": "line",
            "indent": 1,
        },
        {
            "key": "profit",
            "label": "Accounting Profit" if early_mode else "Net Income",
            "values": [snap.income_statement.net_income],
            "role": "total",
        },
    ]
    bs_rows = [
        {
            "key": "cash",
            "label": "Cash in bank",
            "values": [snap.balance_sheet_start.cash, snap.balance_sheet_end.cash],
            "role": "line",
        },
        {
            "key": "accounts_receivable",
            "label": profile["ar_label"],
            "values": [0.0, snap.balance_sheet_end.accounts_receivable],
            "role": "line",
        },
        {
            "key": "inventory",
            "label": profile["inv_label"],
            "values": [0.0, snap.balance_sheet_end.inventory],
            "role": "line",
        },
        {
            "key": "ppe_net",
            "label": profile["ppe_label"],
            "values": [snap.balance_sheet_start.ppe_net, snap.balance_sheet_end.ppe_net],
            "role": "line",
        },
        {
            "key": "total_assets",
            "label": "Total Assets",
            "values": [snap.balance_sheet_start.total_assets, snap.balance_sheet_end.total_assets],
            "role": "total",
        },
        {
            "key": "deferred_revenue",
            "label": "Gift cards paid up front (Deferred Revenue)",
            "values": [0.0, snap.balance_sheet_end.deferred_revenue],
            "role": "line",
        },
        {
            "key": "long_term_debt",
            "label": "Bank loan (Liability)",
            "values": [snap.balance_sheet_start.long_term_debt, snap.balance_sheet_end.long_term_debt],
            "role": "line",
        },
        {
            "key": "book_equity",
            "label": "Owner's Equity",
            "values": [snap.balance_sheet_start.book_equity, snap.balance_sheet_end.book_equity],
            "role": "subtotal",
        },
        {
            "key": "total_liabilities_and_equity",
            "label": "Total Liabilities & Equity",
            "values": [
                snap.balance_sheet_start.total_liabilities_and_equity,
                snap.balance_sheet_end.total_liabilities_and_equity,
            ],
            "role": "total",
        },
    ]
    cf_rows = [
        {
            "key": "net_income",
            "label": "Accounting Profit" if early_mode else "Net Income",
            "values": [snap.cash_flow.net_income],
            "role": "line",
        },
        {
            "key": "depreciation",
            "label": "Add back non-cash Depreciation",
            "values": [snap.cash_flow.depreciation],
            "role": "line",
            "indent": 1,
        },
        {
            "key": "delta_ncwc",
            "label": "Less cash tied up in Receivables & Inventory",
            "values": [-snap.cash_flow.delta_ncwc],
            "role": "line",
            "indent": 1,
        },
        {
            "key": "capex_out",
            "label": "Cash spent on new long-lasting equipment",
            "values": [snap.cash_flow.investing_cash_flow],
            "role": "line",
            "indent": 1,
        },
        {
            "key": "change_in_cash",
            "label": "Net Change in Bank Cash",
            "values": [snap.cash_flow.change_in_cash],
            "role": "total",
        },
    ]

    return {
        "component": "FinancialStatementViewer",
        "companyName": profile["name"],
        "filingBadge": "Business Example (Live Math)",
        "isIllustrative": True,
        "unitLabel": "$ in thousands",
        "mode": "what_if",
        "scenarioKey": scenario_key,
        "scenarioBaseline": {
            "revenue": revenue,
            "cogs": cogs,
            "sga": sga,
            "depreciation": dep,
            "interestExpense": interest_exp,
            "taxRate": tax_rate,
            "beginningCash": beg_cash,
            "beginningPpe": beg_ppe,
            "beginningDebt": beg_debt,
            "beginningEquity": beg_eq,
            "creditSalesUncollected": ar,
            "inventoryIncrease": inv,
            "upfrontGiftCardsCash": upfront,
            "capex": capex,
            "dividends": div,
        },
        "prompt": f"Slide credit sales and new equipment purchases at {profile['name']} to watch bank cash move separately from profit.",
        "hint": "Notice how higher uncollected credit sales leave profit unchanged while ending cash shrinks.",
        "misconceptionTag": "profit_equals_cash",
        "explanation": "Profit recognizes earned sales and spreads gear cost via depreciation, whereas Cash reflects every dollar collected or paid today.",
        "drivers": [
            {
                "key": "creditSalesUncollected",
                "label": "Uncollected credit sales",
                "value": ar,
                "min": 0.0,
                "max": round(40.0 * scale, 1),
                "step": round(5.0 * scale, 1),
                "unit": "$k",
                "description": "Sales delivered today where customers pay later.",
            },
            {
                "key": "capex",
                "label": "New equipment bought",
                "value": capex,
                "min": 0.0,
                "max": round(40.0 * scale, 1),
                "step": round(2.0 * scale, 1),
                "unit": "$k",
                "description": "Cash spent today on ovens, machines, or gear.",
            },
        ],
        "statements": [
            {"id": "bs", "label": "Balance Sheet", "periods": ["Start", "End"], "rows": bs_rows},
            {"id": "is", "label": "Income Statement", "periods": ["This Year"], "rows": inc_rows},
            {"id": "cf", "label": "Cash Flow Statement", "periods": ["This Year"], "rows": cf_rows},
        ],
    }
