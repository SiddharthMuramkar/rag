"""Beginner-first deterministic teaching prose, misconception refutations, and interactive widgets for Course 1 (Accounting)."""

from __future__ import annotations

import functools
import re
from collections.abc import Mapping, Sequence
from typing import Any

from ragbot.course import catalog
from ragbot.course.guided_cases import CLINIC_INVOICE, CLINIC_INVOICE_STEP_ID, clinic_invoice_snapshot
from ragbot.course.real_statements import (
    _world_profile,
    illustrative_business_statements,
    real_statement_for_step,
)
from ragbot.finance.math_engine import (
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_income_statement,
    compute_rd_capitalization,
    verify_widget_numbers,
)

# Later-course glossary terms + aliases that must NEVER leak into Course 1 (Accounting) explanations.
_LATER_COURSE_SURFACES: tuple[str, ...] = (
    "time value of money",
    "standard deviation",
    "internal rate of return",
    "enterprise value",
    "cost of capital",
    "net present value",
    "cost of equity",
    "present value",
    "discount rate",
    "terminal value",
    "future value",
    "cost of debt",
    "ev/ebitda",
    "covariance",
    "r-squared",
    "fat tails",
    "skewness",
    "correlation",
    "pe ratio",
    "variance",
    "wacc",
    "capm",
    "beta",
    "irr",
    "npv",
)

# Targeted misconception refutations matching frozen beginner personas + interactive wrong answers.
_MISCONCEPTION_RESPONSES: dict[str, tuple[str, str]] = {
    "profit_equals_cash": (
        "**Profit and bank cash are not the same thing — timing splits them apart.**",
        "When you deliver a sale on **credit**, your shop records profit today even though the **receivable** cash arrives **later**. "
        "And when you buy long-lasting **equipment**, cash leaves your bank immediately while the cost spreads gently across future years.",
    ),
    "upfront_cash_is_revenue": (
        "**Collecting cash up front does not make it earned revenue today.**",
        "Until you **deliver** what the customer paid for each **month**, you still **owe** a **promise** to them. "
        "So accrual rules hold that upfront money inside **Deferred Revenue** — turning it into earned revenue only as each month's service is delivered.",
    ),
    "book_equity_is_market_worth": (
        "**Negative or low book equity does not mean a company is worthless or going bankrupt.**",
        "Accounting **book value** looks backward like a **historian**, recording **historical** costs, early losses, and share **buybacks**. "
        "A company's **market** worth reflects what buyers will pay for its **future** earning power — which is why strong businesses with heavy buybacks or early losses can still be worth billions.",
    ),
    "goodwill_is_brand_value": (
        "**Goodwill never measures how famous a home-grown brand is.**",
        "Accountants create **goodwill** only when one company **bought** or **acquired** another business and **paid** an **excess** price above the target's physical net assets — "
        "making it an acquisition **plug**, not a score of self-built customer loyalty.",
    ),
}


@functools.lru_cache(maxsize=64)
def _accounting_term_surfaces() -> tuple[tuple[str, tuple[str, ...]], ...]:
    """Return ordered `(step_id, surfaces_tuple)` for every step in rebuilt Accounting."""
    course = catalog.find_course("accounting")
    if course is None:
        return ()
    rows: list[tuple[str, tuple[str, ...]]] = []
    for lesson in course.lessons:
        for step in lesson.steps:
            surfaces: list[str] = []
            for item in getattr(step, "introduces_terms", ()):
                surfaces.append(str(item.term))
                surfaces.extend(str(a) for a in item.aliases)
            rows.append((step.id, tuple(s for s in surfaces if s)))
    return tuple(rows)


@functools.lru_cache(maxsize=64)
def forbidden_pattern_for_step(step_id: str | None) -> re.Pattern[str] | None:
    """Compile a case-insensitive word-boundary matcher for terms NOT yet introduced by ``step_id``."""
    if not step_id or not step_id.startswith("acc-"):
        return None
    rows = _accounting_term_surfaces()
    if not rows:
        return None
    seen_target = False
    allowed: set[str] = set()
    forbidden: set[str] = set(_LATER_COURSE_SURFACES)
    for sid, surfaces in rows:
        if not seen_target:
            allowed.update(s.lower() for s in surfaces)
            if sid == step_id:
                seen_target = True
        else:
            for s in surfaces:
                if s.lower() not in allowed:
                    forbidden.add(s)
    if not seen_target or not forbidden:
        return None
    ordered = sorted(forbidden, key=len, reverse=True)
    return re.compile(r"\b(?:" + "|".join(re.escape(s) for s in ordered) + r")\b", re.IGNORECASE)


def contains_forbidden_jargon(text: str, step_id: str | None) -> bool:
    pattern = forbidden_pattern_for_step(step_id)
    if pattern is None or not text:
        return False
    return pattern.search(text) is not None


def filter_plain_sentences(text: str, step_id: str | None) -> str:
    """Keep only excerpt sentences free of unintroduced finance terms for ``step_id``."""
    pattern = forbidden_pattern_for_step(step_id)
    if pattern is None or not text:
        return text
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    kept = [p for p in parts if p and pattern.search(p) is None]
    return " ".join(kept)


def detect_misconception_tag(
    message: str,
    interaction: Mapping[str, Any] | None,
    lesson: Mapping[str, Any],
) -> str | None:
    """Detect whether the learner's question or wrong answer matches a known Accounting misconception."""
    if interaction is not None:
        inputs = interaction.get("inputs") or {}
        outputs = interaction.get("outputs") or {}
        raw_tag = str(inputs.get("misconception_tag") or "").strip()
        is_wrong = inputs.get("correct") is False or (
            isinstance(outputs.get("is_correct"), int | float) and float(outputs["is_correct"]) < 0.5
        )
        if raw_tag and is_wrong and raw_tag in _MISCONCEPTION_RESPONSES:
            return raw_tag
    lower = " ".join((message or "").replace("’", "'").split()).lower()
    if lower:
        cash_words = ("cash", "bank", "checking")
        if ("profit" in lower and any(w in lower for w in cash_words)) or (
            "same thing" in lower and any(w in lower for w in cash_words)
        ):
            return "profit_equals_cash"
        if (
            "gift card" in lower
            or ("up front" in lower and "revenue" in lower)
            or ("upfront" in lower and "revenue" in lower)
            or ("whole year" in lower and "revenue" in lower)
        ):
            return "upfront_cash_is_revenue"
        if (
            "book equity" in lower and ("worth" in lower or "negative" in lower or "bankrupt" in lower)
        ) or "negative book equity" in lower:
            return "book_equity_is_market_worth"
        if "goodwill" in lower and ("brand" in lower or "famous" in lower):
            return "goodwill_is_brand_value"
    adaptive_tag = str(
        ((lesson.get("diagnosis") or {}) if isinstance(lesson.get("diagnosis"), Mapping) else {}).get(
            "misconception_tag"
        )
        or ""
    )
    if adaptive_tag in _MISCONCEPTION_RESPONSES:
        return adaptive_tag
    return None


def misconception_paragraphs(tag: str, world_context: str = "", *, step_id: str | None = None) -> list[str]:
    if tag == "profit_equals_cash" and step_id == CLINIC_INVOICE_STEP_ID:
        invoice = CLINIC_INVOICE
        return [
            "**Profit and bank cash are not the same thing** — timing splits them apart.",
            f"When the clinic delivers a ${invoice.invoice_amount:,} visit on credit, profit counts it today even though the **receivable** cash arrives later — and buying ${invoice.equipment_spending:,} of equipment takes cash out of the bank right away.",
            "Predict first before switching **Paid next month** to **Paid this month** in the clinic exercise, then check your intuition on a new unpaid invoice.",
        ]
    pair = _MISCONCEPTION_RESPONSES.get(tag)
    if pair is None:
        return []
    headline, detail = pair
    profile = _world_profile(world_context)
    example_note = f"Picture how that works at {profile['name']}: check one number at a time so cash and paper profit never blur together."
    return [headline, detail, example_note]


def _world_phrase(world_context: str) -> str:
    clean = world_context.strip()
    if not clean:
        return "a neighborhood shop"
    return _world_profile(clean)["name"]


def build_intro_paragraphs(lesson: Mapping[str, Any], *, action: str) -> list[str]:
    """Build beginner-first plain prose paragraphs for ``welcome_lesson`` or ``start_step``."""
    step_id = str(lesson.get("step_id") or "")
    title = str(lesson.get("step_title") or "this step").strip()
    lesson_title = str(lesson.get("lesson_title") or "this lesson").strip()
    world_context = str(lesson.get("world_context") or "").strip()
    hook = str(lesson.get("everyday_hook") or "").strip()
    objective = str(lesson.get("learning_objective") or "").strip()
    remember = str(lesson.get("remember_line") or "").strip()
    introduces = lesson.get("introduces_terms") or ()
    warmups = lesson.get("warmup_questions") or ()
    detour = lesson.get("active_detour")

    paragraphs: list[str] = []
    if detour and isinstance(detour, Mapping) and not detour.get("completed"):
        paragraphs.append(
            f"Quick detour to lock in an earlier idea (**{title}**) before jumping right back to your lesson."
        )
    elif action == "welcome_lesson":
        paragraphs.append(f"Welcome — let's explore {lesson_title}, starting gently with {title}.")
        if warmups:
            paragraphs.append(
                "Before we begin today's new idea, answer the two quick warm-up recall questions on screen so earlier concepts stay sharp."
            )
            return paragraphs

    if hook:
        if world_context and not lesson.get("reviewed_example"):
            paragraphs.append(
                f"Picture {_world_phrase(world_context)}: {hook[0].lower() + hook[1:] if len(hook) > 1 else hook}"
            )
        else:
            paragraphs.append(hook)
    elif objective:
        paragraphs.append(objective)

    if isinstance(introduces, Sequence) and introduces:
        def_sentences: list[str] = []
        for entry in introduces:
            if not isinstance(entry, Mapping):
                continue
            term = str(entry.get("term") or "").strip()
            plain = str(entry.get("plain_definition") or "").strip().rstrip(".")
            if not term or not plain:
                continue
            def_sentences.append(f"**{term}** — {plain}.")
        # Keep each paragraph comfortably below 80 words for smooth reading
        chunk: list[str] = []
        chunk_words = 0
        for sent in def_sentences:
            w = len(sent.split())
            if chunk and chunk_words + w > 62:
                paragraphs.append(" ".join(chunk))
                chunk = [sent]
                chunk_words = w
            else:
                chunk.append(sent)
                chunk_words += w
        if chunk:
            paragraphs.append(" ".join(chunk))
    elif objective and hook:
        paragraphs.append(objective)

    if remember:
        paragraphs.append(f"Worth keeping: **{remember}**.")
    elif not any("**" in p for p in paragraphs):
        paragraphs.append(f"Key focus: **{title}**.")

    if not contains_forbidden_jargon("Try the hands-on check on screen before continuing.", step_id):
        paragraphs.append(
            "Try the interactive check on screen first — you will unlock the next step as soon as you try it or reveal the answer."
        )
    return paragraphs


def build_confusion_paragraphs(
    lesson: Mapping[str, Any],
    adaptive: Mapping[str, Any],
) -> list[str]:
    """Generate diagnostic, detour, or learner-tailored remediation paragraphs."""
    raw_diag = adaptive.get("diagnosis")
    diag: Mapping[str, Any] = raw_diag if isinstance(raw_diag, Mapping) else {}
    gap_kind = str(diag.get("gap_kind") or "example_gap")
    world = str(
        diag.get("learner_world") or lesson.get("world_context") or adaptive.get("world_context") or "coffee shop"
    )
    world_name = _world_phrase(world)
    target_term = str(diag.get("target_term") or "").strip()
    mis_tag = str(diag.get("misconception_tag") or "").strip()

    if gap_kind == "needs_diagnosis":
        return [
            "No rush — getting stuck here is completely normal. Before I draw a new visual, tell me what feels fuzzy so we aim right at it.",
            "Click one option on screen: was it an **unfamiliar word**, the **numbers**, an **earlier idea**, or do you want a fresh shop example?",
        ]
    if gap_kind == "prerequisite_gap":
        if mis_tag == "payment_creates_second_sale":
            return [
                f"The clinic earned the ${CLINIC_INVOICE.invoice_amount:,} when it did the work. "
                "The income statement counted the sale then.",
                "When the customer pays, the amount they owe goes down and the bank balance goes up. "
                "Try the same payment again in the clinic exercise.",
            ]
        title = str(lesson.get("step_title") or "the earlier idea")
        remember = str(lesson.get("remember_line") or "").strip()
        lines = [
            f"Good catch pausing! Let's take a quick detour back to **{title}** so everything clicks cleanly before returning.",
            f"Think through {world_name}: {lesson.get('everyday_hook') or lesson.get('learning_objective') or title}",
        ]
        if remember:
            lines.append(f"Anchor idea: **{remember}**.")
        return lines
    if gap_kind == "misconception" and mis_tag in _MISCONCEPTION_RESPONSES:
        return misconception_paragraphs(mis_tag, world, step_id=str(lesson.get("step_id") or ""))
    if gap_kind == "vocab_gap":
        if lesson.get("step_id") == CLINIC_INVOICE_STEP_ID and "receivable" in target_term.lower():
            invoice = CLINIC_INVOICE
            return [
                f"**Accounts receivable** is simply the ${invoice.invoice_amount:,} the customer still owes the clinic for work already delivered.",
                f"Look at the **Money customers owe** row on the clinic's balance sheet. Once the customer pays, that row drops to $0 and bank cash rises by ${invoice.invoice_amount:,}.",
            ]
        term_label = target_term or str(lesson.get("step_title") or "this term")
        plain = ""
        for entry in lesson.get("introduces_terms") or ():
            if isinstance(entry, Mapping) and (
                str(entry.get("term", "")).lower() == term_label.lower()
                or term_label.lower() in [str(a).lower() for a in (entry.get("aliases") or ())]
            ):
                plain = str(entry.get("plain_definition") or "")
                term_label = str(entry.get("term") or term_label)
                break
        if not plain:
            plain = "simply putting one specific business piece onto its proper scorecard line"
        return [
            f"Great question — forget the scary label for a moment. **{term_label}** just means {plain}.",
            f"Inside **{world_name}**, picture pointing right at that real-world item on the counter and giving it its plain name before adding any math.",
        ]
    if gap_kind == "math_gap":
        if lesson.get("step_id") == CLINIC_INVOICE_STEP_ID:
            invoice = CLINIC_INVOICE
            clinic = clinic_invoice_snapshot(False)
            return [
                f"Start with ${invoice.opening_cash:,} in the bank. Add the ${invoice.cash_sales:,} that arrived. "
                f"Subtract ${invoice.operating_costs:,} in bills and ${invoice.equipment_spending:,} in equipment. "
                f"The clinic has **${clinic.closing_cash:,.0f} in the bank**.",
                f"The ${invoice.invoice_amount:,} invoice stays on the list of money the clinic is owed until it is paid.",
            ]
        return [
            f"Let's slow the arithmetic way down using small round numbers inside **{world_name}**.",
            f"Take it one line at a time on the updated visual — look at **{lesson.get('remember_line') or lesson.get('step_title')}** first before touching any formula.",
        ]
    return [
        f"Let's look at this from inside **{world_name}** with a brand-new everyday example.",
        str(lesson.get("key_takeaway") or lesson.get("learning_objective") or "Walk through the visual step by step."),
    ]


def build_interaction_paragraphs(
    event: Mapping[str, Any],
    lesson: Mapping[str, Any],
) -> list[str] | None:
    """Return bespoke feedback for new Accounting interactive check events, or ``None`` for legacy handling."""
    itype = str(event.get("interaction_type") or "")
    inputs = event.get("inputs") or {}
    outputs = event.get("outputs") or {}
    summary = str(event.get("summary") or "").strip()
    world = str(lesson.get("world_context") or "")

    if itype == "reveal_answer":
        return [
            f"Here is the worked answer ({summary or 'shown on screen'}). No worries at all checking it.",
            "**I've saved this idea** so a quick 20-second recall check brings it back at the start of a later lesson until it sticks naturally.",
        ]
    if itype == "warmup_submit":
        return [
            "Nice work warming up on those earlier ideas — recalling them makes them stick much longer.",
            f"Now let's jump into today's new concept: **{lesson.get('step_title') or 'this step'}**.",
        ]
    if itype == "detour_complete":
        return [
            "**Detour complete!** That earlier piece is locked back in cleanly.",
            "You're right back on your current step — go ahead and give it another try whenever you're ready.",
        ]
    if itype == "confusion_diagnosis":
        gap_kind = str(inputs.get("gap_kind") or "example_gap")
        return build_confusion_paragraphs(
            lesson,
            {
                "diagnosis": {
                    "gap_kind": gap_kind,
                    "target_term": inputs.get("target_term", ""),
                    "learner_world": inputs.get("learner_world", world),
                },
                "world_context": world,
            },
        )
    if itype in {
        "predict_answer",
        "classify_sort",
        "statement_spot",
        "statement_fill",
        "statement_what_if",
        "quiz_answer",
    }:
        mis_tag = detect_misconception_tag("", event, lesson)
        if mis_tag:
            return misconception_paragraphs(mis_tag, world, step_id=str(lesson.get("step_id") or ""))
        is_correct = inputs.get("correct") is True or (
            isinstance(outputs.get("is_correct"), int | float) and float(outputs["is_correct"]) >= 0.99
        )
        is_wrong = inputs.get("correct") is False or (
            isinstance(outputs.get("is_correct"), int | float) and float(outputs["is_correct"]) < 0.5
        )
        if is_wrong:
            return [
                f"Not quite — look closely at what you tried ({summary or 'your choice'}).",
                "Check the plain hint inside the card and test one piece again, or click **Show me the answer** anytime.",
            ]
        if is_correct or itype == "statement_what_if":
            takeaway = str(lesson.get("remember_line") or lesson.get("key_takeaway") or "").strip()
            lines = [f"**Spot on!** {summary or 'You nailed that check.'}"]
            if takeaway:
                lines.append(f"Keep this anchor handy: **{takeaway}** — click Continue when you're ready.")
            return lines
    return None


# ---------------------------------------------------------------------------------------------------
# Widget builders for FinancialStatementViewer, ClassifySortActivity, PredictCheckCard & Bridges
# ---------------------------------------------------------------------------------------------------


def financial_statement_viewer_component(
    *,
    step_id: str | None,
    world_context: str = "",
    cited_ids: Sequence[str] = (),
) -> dict[str, Any]:
    real = real_statement_for_step(step_id or "") if step_id else None
    if real is not None:
        comp = dict(real)
        if cited_ids:
            comp["sourceChunkIds"] = list(cited_ids)
        return comp
    scenario_key = "acc2_gear" if (step_id or "").startswith("acc-02") else "credit_vs_cash"
    comp = illustrative_business_statements(world_context=world_context, scenario_key=scenario_key)
    if cited_ids:
        comp["sourceChunkIds"] = list(cited_ids)
    # Cross-check generated Balance Sheet & Cash Flow totals deterministically via math_engine verifier
    verify_widget_numbers([{"updateComponents": {"components": [comp]}}])
    return comp


def classify_sort_component(
    *,
    step_id: str | None,
    world_context: str = "",
    cited_ids: Sequence[str] = (),
) -> dict[str, Any]:
    profile = _world_profile(world_context)
    shop = profile["name"]
    sid = step_id or ""

    if sid == "acc-01-financial-statements-overview--s2":
        data: dict[str, Any] = {
            "component": "ClassifySortActivity",
            "title": f"Sort {shop} Into Own, Owe & Made",
            "prompt": f"Drop each everyday item at {shop} into the right plain-English accounting bucket.",
            "hint": "Ask: Is it something we own, a bill we owe others, owners' stake, customer sales, or costs used up?",
            "buckets": [
                {"id": "asset", "label": "Own (Assets)", "description": "Useful resources the business owns"},
                {"id": "liability", "label": "Owe (Liabilities)", "description": "Debts owed to outsiders"},
                {"id": "equity", "label": "Owners' Stake (Equity)", "description": "What stays for owners"},
                {"id": "revenue", "label": "Sales (Revenue)", "description": "Customer sales earned"},
                {"id": "expense", "label": "Costs Used (Expense)", "description": "Daily supplies and rent used"},
            ],
            "items": [
                {
                    "id": "i1",
                    "label": f"{profile['ppe_label'].split('(')[0].strip()} worth $18,000",
                    "detail": "Long-lasting gear you own",
                    "correctBucketId": "asset",
                    "explanation": "Gear you own that helps run the shop for years is an Asset.",
                },
                {
                    "id": "i2",
                    "label": "Unpaid $6,000 bank starter loan",
                    "detail": "Must be repaid to the bank",
                    "correctBucketId": "liability",
                    "explanation": "Money owed to lenders or suppliers is a Liability.",
                },
                {
                    "id": "i3",
                    "label": "$12,000 cash owners put in at launch",
                    "detail": "Owners' leftover claim",
                    "correctBucketId": "equity",
                    "explanation": "Starter capital plus kept profits belongs to Equity.",
                },
                {
                    "id": "i4",
                    "label": f"$4,500 of {profile['revenue_label'].lower()} this week",
                    "detail": "Goods delivered to paying customers",
                    "correctBucketId": "revenue",
                    "explanation": "Delivered customer sales are Revenue.",
                },
                {
                    "id": "i5",
                    "label": "$1,400 spent on flour, rent & wages used this week",
                    "detail": "Consumed earning those sales",
                    "correctBucketId": "expense",
                    "explanation": "Day-to-day inputs consumed to deliver sales are Expenses.",
                },
            ],
        }
    elif sid == "acc-01-financial-statements-overview--s3":
        data = {
            "component": "ClassifySortActivity",
            "title": "Match Each Question to the Right Scorecard",
            "prompt": f"Choose which of the three financial scorecards answers each question about {shop}.",
            "hint": "One-day snapshot of own/owe = Balance Sheet; sales & profit over time = Income Statement; bank cash in/out = Cash Flow Statement.",
            "buckets": [
                {"id": "is", "label": "Income Statement", "description": "Sales, expenses & profit over a period"},
                {"id": "bs", "label": "Balance Sheet", "description": "One-day photo of assets, liabilities & equity"},
                {"id": "cf", "label": "Cash Flow Statement", "description": "Actual bank cash flowing in and out"},
            ],
            "items": [
                {
                    "id": "q1",
                    "label": "How much revenue and profit did we make over 2024?",
                    "correctBucketId": "is",
                    "explanation": "The Income Statement measures revenues, expenses, and profit over a full period.",
                },
                {
                    "id": "q2",
                    "label": "What assets do we own and debts do we owe on December 31?",
                    "correctBucketId": "bs",
                    "explanation": "The Balance Sheet is a snapshot on one specific day showing assets, liabilities, and equity.",
                },
                {
                    "id": "q3",
                    "label": "Did our actual bank checking account rise or shrink this year?",
                    "correctBucketId": "cf",
                    "explanation": "The Cash Flow Statement tracks every real dollar entering or leaving the bank.",
                },
            ],
        }
    elif sid == "acc-02-cash-vs-profit--s3":
        data = {
            "component": "ClassifySortActivity",
            "title": f"Today's Sales vs. Balance Sheet Waitlist ({shop})",
            "prompt": "Sort each tricky money event: does it hit today's sales/profit immediately, or wait on the Balance Sheet first?",
            "hint": "Ask: Has the customer already received the product/service today, or is cash/inventory still waiting?",
            "buckets": [
                {
                    "id": "now",
                    "label": "Hits Income Statement Now",
                    "description": "Already delivered or earned this month",
                },
                {
                    "id": "wait",
                    "label": "Waits on Balance Sheet",
                    "description": "Promise owed or unsold stock waiting",
                },
            ],
            "items": [
                {
                    "id": "t1",
                    "label": "Customer pays $120 cash today for an unused annual gift card",
                    "correctBucketId": "wait",
                    "misconceptionTag": "upfront_cash_is_revenue",
                    "explanation": "Upfront cash is a promise still owed (Deferred Revenue liability), not earned revenue yet.",
                },
                {
                    "id": "t2",
                    "label": "You deliver $500 of goods today on an unpaid 30-day tab",
                    "correctBucketId": "now",
                    "misconceptionTag": "profit_equals_cash",
                    "explanation": "Under accrual rules, delivered goods count as Revenue today alongside Accounts Receivable.",
                },
                {
                    "id": "t3",
                    "label": "You buy $800 of raw beans sitting unsold in the back room",
                    "correctBucketId": "wait",
                    "explanation": "Unsold stock waits in Inventory until a customer buys it.",
                },
                {
                    "id": "t4",
                    "label": "Supplier sends $300 bill due next month for supplies already used",
                    "correctBucketId": "now",
                    "explanation": "Costs already used match this month's sales as an Expense alongside Accounts Payable.",
                },
            ],
        }
    elif sid == "acc-03-income-statement--s2":
        data = {
            "component": "ClassifySortActivity",
            "title": f"Product Cost (COGS) vs. Running Expenses ({shop})",
            "prompt": "Separate direct making/delivery costs (above Gross Profit) from ongoing corporate running costs.",
            "hint": "COGS rises cleanly with each item shipped; Operating Expenses keep the lights on and market the brand.",
            "buckets": [
                {
                    "id": "cogs",
                    "label": "Cost of Goods Sold",
                    "description": "Direct parts, ingredients & shipping per unit",
                },
                {
                    "id": "opex",
                    "label": "Operating Expense",
                    "description": "Rent, marketing, headquarters & management",
                },
            ],
            "items": [
                {
                    "id": "c1",
                    "label": f"{profile['cogs_label']}",
                    "correctBucketId": "cogs",
                    "explanation": "Direct materials for each item sold belong in Cost of Goods Sold.",
                },
                {
                    "id": "c2",
                    "label": "Annual billboard & digital advertising campaign",
                    "correctBucketId": "opex",
                    "explanation": "Marketing and selling costs sit inside Operating Expenses below Gross Profit.",
                },
                {
                    "id": "c3",
                    "label": "Headquarters manager salary and monthly rent",
                    "correctBucketId": "opex",
                    "explanation": "Corporate office overhead and rent are Operating Expenses.",
                },
                {
                    "id": "c4",
                    "label": "Packaging & delivery postage for each customer box",
                    "correctBucketId": "cogs",
                    "explanation": "Per-unit fulfillment and packaging costs sit in Cost of Goods Sold.",
                },
            ],
        }
    else:  # acc-05-cash-flow-statement--s1 & general fallback
        data = {
            "component": "ClassifySortActivity",
            "title": f"Sort {shop} Cash Flows Into 3 Buckets",
            "prompt": "Place each cash dollar into Operations (running daily), Investing (long-term gear/buys), or Financing (lenders & owners).",
            "hint": "Check WHO you traded cash with: customers/suppliers = Operating, equipment/acquisitions = Investing, banks/shareholders = Financing.",
            "buckets": [
                {
                    "id": "cfo",
                    "label": "Operating Cash Flow",
                    "description": "Cash collected from sales and daily suppliers",
                },
                {
                    "id": "cfi",
                    "label": "Investing Cash Flow",
                    "description": "Buying/selling long-term gear or businesses",
                },
                {"id": "cff", "label": "Financing Cash Flow", "description": "Loans, repayments, dividends & buybacks"},
            ],
            "items": [
                {
                    "id": "cf1",
                    "label": "Cash collected from daily customers",
                    "correctBucketId": "cfo",
                    "explanation": "Daily customer collections flow straight into Operating Cash Flow.",
                },
                {
                    "id": "cf2",
                    "label": f"Cash spent buying new {profile['ppe_label'].split('(')[0].strip().lower()}",
                    "correctBucketId": "cfi",
                    "explanation": "Buying long-term equipment is a long-term cash outlay inside Investing Cash Flow.",
                },
                {
                    "id": "cf3",
                    "label": "Cash borrowed from a 5-year bank loan",
                    "correctBucketId": "cff",
                    "explanation": "Raising money from banks or bondholders sits in Financing Cash Flow.",
                },
                {
                    "id": "cf4",
                    "label": "Cash dividends sent back to shop owners",
                    "correctBucketId": "cff",
                    "explanation": "Returning cash to shareholders sits in Financing Cash Flow.",
                },
            ],
        }
    if cited_ids:
        data["sourceChunkIds"] = list(cited_ids)
    return data


def predict_check_component(
    *,
    step_id: str | None,
    step_title: str | None,
    world_context: str = "",
    diagnosis: Mapping[str, Any] | None = None,
    warmup_questions: Sequence[Mapping[str, Any]] = (),
    source_chunk_id: str | None = None,
) -> dict[str, Any]:
    profile = _world_profile(world_context)
    shop = profile["name"]
    sid = step_id or ""

    if warmup_questions:
        comp: dict[str, Any] = {
            "component": "PredictCheckCard",
            "mode": "warmup",
            "title": "Quick Recall From Earlier Lessons",
            "prompt": "Answer these two short warm-up questions from earlier lessons before exploring today's new concept.",
            "questions": [dict(q) for q in warmup_questions],
        }
        if source_chunk_id:
            comp["sourceChunkId"] = source_chunk_id
        return comp

    if isinstance(diagnosis, Mapping) and diagnosis.get("gap_kind") == "needs_diagnosis":
        world_suffix = f" from {world_context.strip()}" if world_context.strip() else ""
        comp = {
            "component": "PredictCheckCard",
            "mode": "diagnostic",
            "title": f"Pinpoint What Feels Fuzzy in '{step_title or 'This Step'}'",
            "prompt": "Pick whichever button matches where you paused—we'll build a tailored visual aimed directly at that piece.",
            "options": [
                {
                    "id": "d-vocab",
                    "label": "A word",
                    "text": "An unfamiliar finance word got in the way.",
                    "gapKind": "vocab_gap",
                },
                {
                    "id": "d-math",
                    "label": "Numbers",
                    "text": "The arithmetic or step-by-step numbers need breaking down.",
                    "gapKind": "math_gap",
                },
                {
                    "id": "d-prereq",
                    "label": "Earlier idea",
                    "text": "I feel shaky on an earlier idea this step builds on.",
                    "gapKind": "prerequisite_gap",
                },
                {
                    "id": "d-example",
                    "label": "New example",
                    "text": f"Show me a fresh everyday story{world_suffix}.",
                    "gapKind": "example_gap",
                },
            ],
        }
        if source_chunk_id:
            comp["sourceChunkId"] = source_chunk_id
        return comp

    if sid == "acc-01-financial-statements-overview--s1":
        card: dict[str, Any] = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Quick Guess: What Does an Accountant Do?",
            "scenario": f"Imagine opening {shop} with your savings and keeping every receipt.",
            "prompt": "Before flipping ahead: is an accountant's core job guessing next year's stock price, or recording what already happened?",
            "inputKind": "mcq",
            "options": [
                {"id": "a", "label": "A", "text": "Record and organize past money moves fairly under steady rules."},
                {"id": "b", "label": "B", "text": "Forecast tomorrow's share prices on Wall Street."},
                {"id": "c", "label": "C", "text": "Hide embarrassing receipts so the business always looks good."},
            ],
            "correctOptionId": "a",
            "hint": "Think: historian vs. fortune teller.",
            "revealExplanation": "An accountant is a historian: financial statements report past transactions cleanly so analysts can make decisions about the future.",
        }
    elif sid == "acc-02-cash-vs-profit--s1":
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Predict First: Unpaid Customer Invoice",
            "scenario": f"{shop} delivers $500 of goods today to a regular customer who promises to pay 30 days later.",
            "prompt": "Under accrual rules, how much revenue and bank cash appear on today's scorecards?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "$500 Revenue today and $500 Accounts Receivable, with $0 new bank cash yet.",
                },
                {
                    "id": "b",
                    "label": "B",
                    "text": "$500 Revenue AND +$500 Cash in the bank immediately.",
                    "misconceptionTag": "profit_equals_cash",
                },
                {
                    "id": "c",
                    "label": "C",
                    "text": "$0 Revenue today until cash lands next month.",
                    "misconceptionTag": "profit_equals_cash",
                },
            ],
            "correctOptionId": "a",
            "hint": "Separate when you delivered the order from when the bank check clears.",
            "revealExplanation": "You earned the $500 sale on delivery day (so Revenue rises $500 and Accounts Receivable rises $500), while bank cash stays unchanged until next month.",
        }
    elif sid == "acc-02-cash-vs-profit--s2":
        expected = round(20000.0 / 4.0, 2)
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Predict Gear Wear Per Year",
            "scenario": f"Maya pays $20,000 cash up front at {shop} for new equipment that lasts 4 full years ($0 resale value).",
            "prompt": "How much depreciation expense reduces Year 1's Income Statement (in $)?",
            "inputKind": "numeric",
            "expectedNumeric": expected,
            "tolerancePct": 1.0,
            "expectedUnit": "$",
            "hint": "Split the $20,000 purchase price evenly across the 4 years the machine works.",
            "revealExplanation": "$20,000 / 4 years = $5,000 annual depreciation, even though all $20,000 cash left the bank on Day 1.",
        }
    elif sid == "acc-03-income-statement--s5":
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Decode Young Growth Income Statements",
            "scenario": "A fast-growing bike subscription firm reports +42% Gross Margin yet -21% Operating Margin.",
            "prompt": "What does that pair of numbers tell an analyst?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "Selling each unit makes money, while heavy upfront marketing & overhead exceed today's revenue.",
                },
                {"id": "b", "label": "B", "text": "Every single product sold loses money on direct materials."},
                {"id": "c", "label": "C", "text": "The company forgot to include Revenues on the Income Statement."},
            ],
            "correctOptionId": "a",
            "hint": "Gross Profit checks unit making costs; Operating Income subtracts running and growth overhead.",
            "revealExplanation": "Positive Gross Profit shows healthy product economics; negative Operating Income reflects scaling overhead invested to grow.",
        }
    elif sid == "acc-04-balance-sheet--s2":
        bs = compute_balance_sheet(
            cash=25.0,
            accounts_receivable=15.0,
            inventory=20.0,
            ppe_net=60.0,
            accounts_payable=15.0,
            long_term_debt=60.0,
        )
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Solve the Balance Sheet Identity",
            "scenario": f"{shop} owns $120M in Total Assets and owes $75M in Total Liabilities.",
            "prompt": "Because Assets = Liabilities + Equity always balances, what is Equity Book Value (in $M)?",
            "inputKind": "numeric",
            "expectedNumeric": round(bs.book_equity, 2),
            "tolerancePct": 1.0,
            "expectedUnit": "$M",
            "hint": "Equity = Total Assets ($120M) minus Total Liabilities ($75M).",
            "revealExplanation": "$120M Total Assets - $75M Total Liabilities = $45M Equity Book Value.",
        }
    elif sid == "acc-04-balance-sheet--s3":
        bs = compute_balance_sheet(
            cash=15.0,
            accounts_receivable=25.0,
            inventory=20.0,
            ppe_net=40.0,
            accounts_payable=25.0,
            short_term_debt=10.0,
            long_term_debt=20.0,
        )
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Compute Non-Cash Working Capital",
            "scenario": "Current Assets total $60M (including $15M Cash). Current Liabilities total $35M (including $10M Short-Term Debt).",
            "prompt": "Strip out Cash and Short-Term Debt to calculate Non-Cash Working Capital (in $M).",
            "inputKind": "numeric",
            "expectedNumeric": round(bs.non_cash_working_capital, 2),
            "tolerancePct": 1.0,
            "expectedUnit": "$M",
            "hint": "($60M Current Assets - $15M Cash) minus ($35M Current Liabilities - $10M Short-Term Debt).",
            "revealExplanation": "$45M Non-Cash Current Assets - $25M Non-Debt Current Liabilities = $20M Non-Cash Working Capital.",
        }
    elif sid == "acc-04-balance-sheet--s5":
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Where Does Goodwill Actually Come From?",
            "scenario": "Coffee Brand A builds world-famous customer loyalty organically; Coffee Brand B buys a small rival for $50M above its net physical assets.",
            "prompt": "Which company records $50M of Goodwill on its Balance Sheet?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "Only Brand B, because Goodwill only records the excess price paid in an acquisition.",
                },
                {
                    "id": "b",
                    "label": "B",
                    "text": "Brand A, because Goodwill measures customer loyalty and brand fame.",
                    "misconceptionTag": "goodwill_is_brand_value",
                },
                {"id": "c", "label": "C", "text": "Both add $50M automatically every December."},
            ],
            "correctOptionId": "a",
            "hint": "Accountants record self-built brands at near zero, while M&A creates an overpayment plug.",
            "revealExplanation": "Goodwill is solely an acquisition accounting plug (excess price paid when buying another company), never home-grown brand reputation.",
        }
    elif sid == "acc-05-cash-flow-statement--s3":
        cf = compute_cash_flow_statement(net_income=30.0, depreciation=12.0, delta_ncwc=0.0, capex=12.0)
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Calculate Free Cash Flow",
            "scenario": f"{shop} collects $42M Operating Cash Flow and must spend $12M in Capital Expenditures to keep gear updated.",
            "prompt": "What is Free Cash Flow after necessary CapEx (in $M)?",
            "inputKind": "numeric",
            "expectedNumeric": round(cf.free_cash_flow, 2),
            "tolerancePct": 1.0,
            "expectedUnit": "$M",
            "hint": "Free Cash Flow = Operating Cash Flow ($42M) - Capital Expenditures ($12M).",
            "revealExplanation": "$42M Operating Cash Flow - $12M CapEx = $30M real Free Cash Flow (unlike EBITDA, which ignores CapEx).",
        }
    elif sid == "acc-06-how-statements-connect--s3":
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Working Capital Direction Check",
            "scenario": f"{shop} delivers more orders on 30-day credit, pushing Accounts Receivable up by $20M this year (all else equal).",
            "prompt": "What happens to this year's Operating Cash Flow?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "Operating Cash Flow drops by $20M because customers owe that cash later.",
                },
                {
                    "id": "b",
                    "label": "B",
                    "text": "Operating Cash Flow rises by $20M immediately.",
                    "misconceptionTag": "profit_equals_cash",
                },
                {"id": "c", "label": "C", "text": "Zero effect on Operating Cash Flow."},
            ],
            "correctOptionId": "a",
            "hint": "Growing unpaid customer tabs tie up real cash out of your register.",
            "revealExplanation": "Rising Accounts Receivable consumes $20M of Operating Cash Flow until customers pay their invoices.",
        }
    elif sid == "acc-06-how-statements-connect--s4":
        bs = compute_balance_sheet(cash=10.0, ppe_net=50.0 + 18.0 - 8.0)
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Equipment Roll-Forward Balance",
            "scenario": "Start of year PP&E = $50M. During the year the firm spends $18M in CapEx and records $8M Depreciation.",
            "prompt": "What is Ending PP&E on the year-end Balance Sheet (in $M)?",
            "inputKind": "numeric",
            "expectedNumeric": round(bs.ppe_net, 2),
            "tolerancePct": 1.0,
            "expectedUnit": "$M",
            "hint": "Ending PP&E = Beginning PP&E ($50M) + CapEx ($18M) - Depreciation ($8M).",
            "revealExplanation": "$50M + $18M new gear - $8M wear = $60M Ending PP&E.",
        }
    elif sid == "acc-07-fixing-accounting--s1":
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Why GAAP Distorts Innovation Firms",
            "scenario": "Both Factory A ($100M machine) and Tech Lab B ($100M R&D) spend $100M today for 5-year payoffs.",
            "prompt": "Which company reports lower Year-1 Operating Income under standard accounting rules?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "Tech Lab B, because accounting expenses 100% of R&D on Day 1 instead of depreciating it over 5 years.",
                },
                {"id": "b", "label": "B", "text": "Factory A, because factories expense machines 100% on Day 1."},
                {"id": "c", "label": "C", "text": "Both show the exact same Year-1 Operating Income."},
            ],
            "correctOptionId": "a",
            "hint": "Compare 5-year depreciation ($20M) against immediate 100% R&D expensing ($100M).",
            "revealExplanation": "Factory A shows only $20M Year-1 depreciation while Tech Lab B deducts the full $100M R&D right away.",
        }
    elif sid == "acc-07-fixing-accounting--s2":
        rd = compute_rd_capitalization(
            current_rd=100.0,
            past_rd_by_year=(40.0, 40.0, 40.0, 40.0, 40.0),
            amort_life=5,
            stated_ebit=60.0,
            stated_book_equity=200.0,
        )
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Capitalize R&D to Compute Adjusted Operating Income",
            "scenario": "CloudPulse reported $60M Stated Operating Income after expensing $100M R&D this year. Past R&D creates $40M annual amortization.",
            "prompt": "What is CloudPulse's R&D-Adjusted Operating Income (in $M)?",
            "inputKind": "numeric",
            "expectedNumeric": round(rd.adjusted_ebit, 2),
            "tolerancePct": 1.0,
            "expectedUnit": "$M",
            "hint": "Adjusted EBIT = Stated EBIT ($60M) + Current R&D ($100M) - R&D Amortization ($40M).",
            "revealExplanation": "$60M + $100M - $40M = $120M Adjusted Operating Income.",
        }
    elif sid == "acc-07-fixing-accounting--s3":
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Why Leases Belong Inside Debt",
            "scenario": "An airline signs 10-year non-cancelable leases on aircraft rather than borrowing bank debt to buy them.",
            "prompt": "Why does an analyst convert fixed multi-year Operating Lease commitments into Debt?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "Fixed lease promises create unavoidable multi-year obligations just like bank loan debt.",
                },
                {
                    "id": "b",
                    "label": "B",
                    "text": "Operating leases are optional payments a store can skip whenever sales dip.",
                },
                {"id": "c", "label": "C", "text": "To make total debt appear smaller than it really is."},
            ],
            "correctOptionId": "a",
            "hint": "Compare a non-cancelable store or airplane lease to an equipment loan.",
            "revealExplanation": "Because contractual lease payments cannot be skipped cleanly in a downturn, treating them like Debt puts leased and owned firms on equal footing.",
        }
    elif sid == "acc-08-ratios-and-real-filings--s3":
        expected_roic = round((75.0 / 300.0) * 100.0, 2)
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": "Calculate Pre-Tax ROIC",
            "scenario": f"{shop} generates $75M Operating Income (EBIT) using $300M of Invested Capital (Debt + Book Equity - Cash).",
            "prompt": "What is its pre-tax Return on Invested Capital (ROIC, in %)?",
            "inputKind": "numeric",
            "expectedNumeric": expected_roic,
            "tolerancePct": 1.0,
            "expectedUnit": "%",
            "hint": "Divide Operating Income ($75M) by Invested Capital ($300M), then express as a percentage.",
            "revealExplanation": "$75M / $300M = 25% pre-tax ROIC — measuring how hard total capital works regardless of debt mix.",
        }
    else:
        card = {
            "component": "PredictCheckCard",
            "mode": "predict",
            "title": f"Quick Check: {step_title or 'Core Intuition'} ({shop})",
            "scenario": f"Apply this idea to {shop} before checking the detailed answer.",
            "prompt": f"What matters most to remember about {step_title or 'this step'}?",
            "inputKind": "mcq",
            "options": [
                {
                    "id": "a",
                    "label": "A",
                    "text": "Separate when money is earned or committed from when bank cash happens to clear.",
                },
                {
                    "id": "b",
                    "label": "B",
                    "text": "Bank cash and reported profit always match dollar-for-dollar.",
                    "misconceptionTag": "profit_equals_cash",
                },
            ],
            "correctOptionId": "a",
            "hint": f"Think about how {shop} tracks events over time.",
            "revealExplanation": "Separating economic timing from checkbook cash movement unlocks how all three financial statements work.",
        }
    if source_chunk_id:
        card["sourceChunkId"] = source_chunk_id
    return card


def income_statement_bridge_component(
    *,
    world_context: str = "",
    cited_ids: Sequence[str] = (),
) -> dict[str, Any]:
    """Build a pure Income Statement waterfall (Revenue -> COGS -> GP -> OpEx -> EBIT -> Interest/Taxes -> Net Income)."""
    profile = _world_profile(world_context)
    shop = profile["name"]
    scale = float(profile["rev_scale"])
    stmt = compute_income_statement(
        revenue=round(100.0 * scale, 2),
        cogs=round(45.0 * scale, 2),
        sga=round(25.0 * scale, 2),
        depreciation=round(5.0 * scale, 2),
        interest_expense=round(3.0 * scale, 2),
        tax_rate=0.25,
    )
    opex = round(stmt.sga + stmt.depreciation, 2)
    fin_and_tax = round(stmt.interest_expense + stmt.income_taxes, 2)
    return {
        "component": "FinancialStatementBridge",
        "title": f"{shop}: Top-Line Revenue to Bottom-Line Net Income",
        "subtitle": "Illustrative figures computed step by step from the Income Statement.",
        "unit": "$k",
        "modeLabel": "Income Statement Margins",
        "steps": [
            {
                "id": "rev",
                "label": "Revenue (100%)",
                "amount": round(stmt.revenue, 2),
                "kind": "start",
                "explanation": "Total sales delivered to customers at the top of the Income Statement.",
            },
            {
                "id": "cogs",
                "label": "Cost of Goods Sold",
                "amount": round(stmt.cogs, 2),
                "kind": "subtract",
                "explanation": "Direct cost of materials and making each item sold.",
            },
            {
                "id": "gp",
                "label": f"Gross Profit ({stmt.gross_margin_pct:.0f}% margin)",
                "amount": round(stmt.gross_profit, 2),
                "kind": "subtotal",
                "explanation": "Revenue minus Cost of Goods Sold before corporate running expenses.",
            },
            {
                "id": "opex",
                "label": "Operating Expenses",
                "amount": opex,
                "kind": "subtract",
                "explanation": "Ongoing shop rent, marketing, wages, and gear depreciation.",
            },
            {
                "id": "ebit",
                "label": f"Operating Income ({stmt.operating_margin_pct:.0f}% margin)",
                "amount": round(stmt.operating_income, 2),
                "kind": "subtotal",
                "explanation": "Core business Operating Income earned before lender interest and income taxes.",
            },
            {
                "id": "fin_tax",
                "label": "Financing Expense & Taxes",
                "amount": fin_and_tax,
                "kind": "subtract",
                "explanation": "Borrowing interest paid to lenders plus government income taxes.",
            },
            {
                "id": "ni",
                "label": f"Net Income ({stmt.net_margin_pct:.1f}% margin)",
                "amount": round(stmt.net_income, 2),
                "kind": "total",
                "explanation": "Final Net Income kept for owners after all operating and financing costs.",
            },
        ],
        "targetStepId": "fin_tax",
        "experimentPrompt": (
            "Click the bridge bar that removes borrowing costs and taxes to turn Operating Income into Net Income "
            "(or click any bar to inspect its layer)."
        ),
        "sourceChunkIds": list(cited_ids),
    }


def tailor_adaptive_component_for_world(
    component: dict[str, Any],
    *,
    world_context: str,
    step_id: str | None,
    diagnosis: Mapping[str, Any] | None,
) -> dict[str, Any]:
    """Tailor any adaptive visual component to the learner's ``world_context`` and ``diagnosis`` cleanly."""
    effective_world = str((diagnosis or {}).get("learner_world") or world_context or "").strip()
    if not effective_world and diagnosis is None:
        return component
    profile = _world_profile(effective_world)
    shop = profile["name"]
    short_shop = shop if len(shop) <= 26 else "Your Shop"
    comp_name = component.get("component")
    focus_label = str((diagnosis or {}).get("target_term") or "").strip() or "Step by Step"

    out = dict(component)
    diag = diagnosis or {}
    diag_gap = str(diag.get("gap_kind") or "")
    diag_term = str(diag.get("target_term") or "").lower()
    diag_mis = str(diag.get("misconception_tag") or "")
    if (
        step_id == CLINIC_INVOICE_STEP_ID
        and diag_gap == "vocab_gap"
        and "receivable" in diag_term
        and comp_name == "ConceptBreakdownMap"
    ):
        invoice = CLINIC_INVOICE
        out["title"] = "What Accounts Receivable Means in Your Clinic"
        out["centralConcept"] = f"The ${invoice.invoice_amount:,} invoice the customer still owes"
        out["plainEnglishAnalogy"] = (
            f"The clinic finished a ${invoice.invoice_amount:,} visit and sent a bill. Until cash arrives, that unpaid bill sits on the Money customers owe row."
        )
        out["nodes"] = [
            {
                "id": "work",
                "label": "Clinic Visit Delivered",
                "role": "input",
                "plainExplanation": f"The clinic delivered ${invoice.invoice_amount:,} of work, so sales and profit already count it.",
            },
            {
                "id": "owed",
                "label": "Money Customers Owe",
                "role": "output",
                "plainExplanation": f"Accounts receivable records the ${invoice.invoice_amount:,} still waiting to be paid on the balance sheet.",
            },
            {
                "id": "paid",
                "label": "Customer Pays Cash",
                "role": "driver",
                "plainExplanation": f"When payment arrives, Money customers owe falls to $0 and bank cash rises by ${invoice.invoice_amount:,}.",
            },
            {
                "id": "pitfall",
                "label": "Counting a Second Sale",
                "role": "pitfall",
                "plainExplanation": "Getting paid does not create new profit — it simply turns what you were owed into bank cash.",
            },
        ]
        out["edges"] = [
            {"from": "work", "to": "owed", "relationship": "creates unpaid bill"},
            {"from": "paid", "to": "owed", "relationship": "clears to $0"},
            {"from": "pitfall", "to": "paid", "relationship": "confuses payment with new sale"},
        ]
        out["tryThisPrompt"] = "Switch to Paid this month and watch Money customers owe drop to $0."
        if not out.get("sourceChunkId"):
            out["sourceChunkId"] = "course:acc-02-cash-vs-profit--s1"
        return out
    if (
        step_id == CLINIC_INVOICE_STEP_ID
        and diag_gap == "misconception"
        and diag_mis == "profit_equals_cash"
        and comp_name == "FinancialComparisonTable"
    ):
        unpaid = clinic_invoice_snapshot(False)
        paid = clinic_invoice_snapshot(True)
        out["title"] = "Clinic Profit vs. Bank Cash"
        out["subtitle"] = "Same $30,000 of work and $18,000 profit — only payment timing changes bank cash."
        out["columns"] = [
            {"key": "line", "label": "Statement line", "align": "left", "unit": ""},
            {"key": "unpaid", "label": "Paid next month", "align": "right", "unit": "$"},
            {"key": "paid", "label": "Paid this month", "align": "right", "unit": "$"},
        ]
        out["rows"] = [
            {
                "line": "Work earned (revenue)",
                "unpaid": CLINIC_INVOICE.cash_sales + CLINIC_INVOICE.invoice_amount,
                "paid": CLINIC_INVOICE.cash_sales + CLINIC_INVOICE.invoice_amount,
            },
            {"line": "Profit (income statement)", "unpaid": int(unpaid.profit), "paid": int(paid.profit)},
            {
                "line": "Money customers owe (receivable)",
                "unpaid": int(unpaid.receivables),
                "paid": int(paid.receivables),
            },
            {"line": "Closing bank cash", "unpaid": int(unpaid.closing_cash), "paid": int(paid.closing_cash)},
        ]
        out["highlightColumn"] = "paid"
        out["footnote"] = (
            "Fictional clinic case: collecting the $20,000 invoice lifts bank cash by $20,000 while profit stays $18,000."
        )
        return out
    # Never leak premature finance jargon on early Accounting adaptive rebuilds while keeping STRICT schemas valid.
    if step_id and step_id.startswith("acc-") and contains_forbidden_jargon(str(out), step_id):
        pattern = forbidden_pattern_for_step(step_id)
        if comp_name == "ConceptBreakdownMap":
            out["title"] = f"{shop}: Plain-English View ({focus_label})"
            out["centralConcept"] = f"Tracking {focus_label} in everyday activity"
            out["plainEnglishAnalogy"] = (
                f"Inside {shop}, look at what was delivered to customers separately from when bank cash actually moves."
            )[:240]
            out["nodes"] = [
                {
                    "id": "events",
                    "label": f"{short_shop} Orders",
                    "role": "input",
                    "plainExplanation": f"Completed orders that {shop} actually handed over to paying customers.",
                },
                {
                    "id": "timing",
                    "label": "Cash Arrival Timing",
                    "role": "driver",
                    "plainExplanation": "Customer tabs and supplier bills settle on their own calendar dates.",
                },
                {
                    "id": "result",
                    "label": "Clear Money Picture",
                    "role": "output",
                    "plainExplanation": "Keeping delivery separate from cash timing shows what really happened.",
                },
                {
                    "id": "guess",
                    "label": "Mixing Cash With Timing",
                    "role": "pitfall",
                    "plainExplanation": "Counting uncollected promises and paid-later bills together hides true progress.",
                },
            ]
            out["edges"] = [
                {"from": "events", "to": "timing", "relationship": "moves on different dates than"},
                {"from": "timing", "to": "result", "relationship": "clarifies"},
                {"from": "guess", "to": "result", "relationship": "distorts"},
            ]
            out["tryThisPrompt"] = ""
            if not out.get("sourceChunkId"):
                out["sourceChunkId"] = "course:acc-01-financial-statements-overview--s1"
            return out
        if pattern is not None:
            preserve_keys = frozenset(
                {
                    "component",
                    "id",
                    "symbol",
                    "align",
                    "kind",
                    "role",
                    "from",
                    "to",
                    "key",
                    "highlightColumn",
                    "sourceChunkId",
                    "sourceChunkIds",
                }
            )

            def _scrub(val: Any) -> Any:
                if isinstance(val, str):
                    return pattern.sub("key item", val)
                if isinstance(val, list):
                    return [_scrub(x) for x in val]
                if isinstance(val, dict):
                    return {k: (v if k in preserve_keys else _scrub(v)) for k, v in val.items()}
                return val

            out = _scrub(out)

    if effective_world:
        if comp_name == "ConceptBreakdownMap":
            out["title"] = f"{shop}: {out.get('title', 'Visual Guide')}"
            base_analogy = str(out.get("plainEnglishAnalogy") or "").strip()
            prefixed = (
                f"In {shop}, {base_analogy[0].lower() + base_analogy[1:] if len(base_analogy) > 1 else base_analogy}"
                if base_analogy
                else f"Picture how {shop} handles this step by step."
            )
            out["plainEnglishAnalogy"] = prefixed[:240]
        elif comp_name == "FinancialComparisonTable":
            out["title"] = f"{shop}: {out.get('title', 'Side-by-Side Comparison')}"
            out["footnote"] = f"In {shop}: {out.get('footnote', '')}".strip()
        elif comp_name == "FormulaBreakdownCard":
            out["title"] = f"{shop}: {out.get('title', 'Step-by-Step Math')}"
            out["plainSummary"] = f"Using numbers like {shop}: {out.get('plainSummary', '')}".strip()
        elif comp_name == "FinancialStatementBridge":
            out["title"] = f"{shop}: {out.get('title', 'Step-by-Step Bridge')}"
    return out
