"""Beginner-to-finance query rewriting for semantic and hybrid retrieval."""

import re
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeoutError

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId

_CONTRACTIONS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bhasn['’]t\b"), "has not"),
    (re.compile(r"\bhaven['’]t\b"), "have not"),
    (re.compile(r"\bdidn['’]t\b"), "did not"),
    (re.compile(r"\bdoesn['’]t\b"), "does not"),
    (re.compile(r"\bdon['’]t\b"), "do not"),
    (re.compile(r"\bwhat['’]s\b"), "what is"),
    (re.compile(r"\bthat['’]s\b"), "that is"),
    (re.compile(r"\bit['’]s\b"), "it is"),
    (re.compile(r"\bcan['’]t\b"), "cannot"),
    (re.compile(r"\bwon['’]t\b"), "will not"),
    (re.compile(r"\bisn['’]t\b"), "is not"),
    (re.compile(r"\baren['’]t\b"), "are not"),
)

# Everyday learner wording -> domain terminology used in Damodaran's lectures and slides.
_EXPANSION_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(
            r"\b(not paid|unpaid|has not paid|pay later|invoice|customer owes|owed to me|before cash arrives)\b"
        ),
        "accrual versus cash accounting revenue recognition product service sold recorded revenues",
    ),
    (
        re.compile(
            r"\b(bank balance|cash went down|where did the cash go|out of cash|cash vs profit|profit.*cash|cash.*profit)\b"
        ),
        "accrual vs cash operating cash flow working capital cash flow statement",
    ),
    (
        re.compile(r"\b(what i own|what i owe|own and.*owe|own vs owe|owe to others|left over for owners|net worth)\b"),
        "assets liabilities equity balance sheet accounting identity",
    ),
    (
        re.compile(r"\b(shop made money|business made money|actually made money|made a profit|sales minus costs)\b"),
        "income statement revenues expenses operating profit net income",
    ),
    (
        re.compile(r"\b(money today|dollar today|money next year|money later|wait for money|worth more today)\b"),
        "time value of money discounting compounding present value",
    ),
    (
        re.compile(r"\b(eggs in one basket|spread.*bets|one company|many stocks|owning lots of stocks|diversify)\b"),
        "diversification firm specific risk systematic market risk portfolio",
    ),
    (
        re.compile(
            r"\b(average vs middle|middle number|few.*huge|skewed|outliers|misleading average|average be misleading|typical value|bunch on one side|long tail)\b"
        ),
        "mean vs median central tendency skewed distribution outliers average",
    ),
    (
        re.compile(
            r"\b(jumps around|swings more than the market|moves with the market|bumpy stock|how sensitive.*market)\b"
        ),
        "beta systematic risk market regression bottom up beta",
    ),
    (
        re.compile(r"\b(guaranteed return|safest return|no risk of losing|government bond|zero chance of default)\b"),
        "risk free rate default spread treasury bond expected return",
    ),
    (
        re.compile(r"\b(interest rates go up|rates rise|fixed payout|bond worth less|bond price drop)\b"),
        "bond price yield inverse relationship present value coupons",
    ),
    (
        re.compile(
            r"\b(prices rising|cost of living|buying power|purchasing power|after inflation|sticker rate|real return)\b"
        ),
        "inflation real vs nominal fisher equation tips expected inflation",
    ),
    (
        re.compile(
            r"\b(tax break|interest saves taxes|tax savings from borrowing|tax shield|paying interest on a loan)\b"
        ),
        "after tax cost of debt marginal tax rate interest expense tax savings",
    ),
    (
        re.compile(r"\b(credit score for a company|can it pay interest|how safe is its debt|borrowing rate)\b"),
        "interest coverage ratio synthetic credit rating default spread cost of debt",
    ),
    (
        re.compile(r"\b(blend debt and equity|minimum return.*project|hurdle to beat|cost of funding)\b"),
        "wacc cost of capital market value weights hurdle rate",
    ),
    (
        re.compile(r"\b(research spending|spending on research|lab costs|r&d|renting stores|long term lease)\b"),
        "r&d capitalization operating lease capital expenditure asset",
    ),
    (
        re.compile(
            r"\b(growing fast|does growth.*value|worth growing|reinvesting profits|return on what it invested)\b"
        ),
        "excess return spread roic return on capital cost of capital reinvestment",
    ),
    (
        re.compile(r"\b(cash left over|cash available to all|after reinvesting|cash the business generates)\b"),
        "free cash flow to the firm fcff ebit reinvestment capex working capital",
    ),
    (
        re.compile(r"\b(grow forever|after year ten|steady state|forever growth|end of forecast|long run growth)\b"),
        "terminal value gordon growth stable perpetual risk free rate",
    ),
    (
        re.compile(r"\b(cheap stock|low price to earnings|looks cheap|bargain or trap|cheap trap)\b"),
        "pe ratio fundamentals companion variables cheap trap growth risk",
    ),
    (
        re.compile(r"\b(story.*numbers|story match|narrative|gut feeling|anchoring|bias in valuation)\b"),
        "narrative and numbers valuation biases story plausible",
    ),
    (
        re.compile(r"\b(beat the market|already priced in|news in the price|smart investors|outperform the market)\b"),
        "market efficiency testing market beating schemes",
    ),
    (
        re.compile(r"\b(buy cheap stocks|bargain hunting|safety cushion|buy below value|contrarian)\b"),
        "value investing margin of safety passive screeners contrarians activists",
    ),
    (
        re.compile(r"\b(free lunch|same thing two prices|riskless profit|guaranteed profit)\b"),
        "pure arbitrage riskless near arbitrage convergence",
    ),
    (
        re.compile(
            r"\b(startup|young company|brand new business|mature company|aging company|old company|stages of a company)\b"
        ),
        "corporate life cycle start ups young growth mature declining firms",
    ),
    (
        re.compile(r"\b(pay shareholders back|cash back to owners|buy back shares|buybacks|dividends)\b"),
        "dividends stock buybacks returning cash to stockholders",
    ),
    (
        re.compile(r"\b(too much debt|borrowing too much|going bankrupt|right mix of debt|debt vs stock)\b"),
        "optimal capital structure financing mix trade off bankruptcy distress",
    ),
    (
        re.compile(r"\b(move together|linked or cause|line of best fit|predict one from another|cause and effect)\b"),
        "correlation vs causation regression slope r squared",
    ),
    (
        re.compile(r"\b(small sample|cherry picked|missing failures|survivors only|biased sample)\b"),
        "sampling and bias survivorship bias selection bias",
    ),
    (
        re.compile(
            r"\b(wear and tear|buying a machine|spreading equipment cost|machinery losing value|non cash charge|hit my profit all in one year)\b"
        ),
        "depreciation amortization accounting economic depreciation capital expenditure",
    ),
    (
        re.compile(r"\b(developing country|emerging market|riskier country|investing abroad|foreign country risk)\b"),
        "country risk premium sovereign default spread equity risk premium",
    ),
    (
        re.compile(r"\b(stock price vs what it is worth|worth vs price|intrinsic value|market mood|pricing)\b"),
        "value vs price intrinsic value pricing fundamentals",
    ),
    (
        re.compile(r"\b(buy winners|chasing trends|price charts|keep going up|past prices)\b"),
        "momentum technical analysis charting price trends",
    ),
    (
        re.compile(r"\b(compare similar companies|peer companies|multiples|ev to ebitda|enterprise value)\b"),
        "comparable peer selection multiples ev ebitda companion variables",
    ),
    (
        re.compile(r"\b(day to day cash tied up|inventory and bills|customers owe and suppliers)\b"),
        "working capital non cash working capital accounts receivable inventory payables",
    ),
    (
        re.compile(r"\b(gross margin|cost of making|cost just to make|direct cost of goods|before rent|markup)\b"),
        "cogs cost of goods sold operating expenses gross profit gross margin",
    ),
    (
        re.compile(r"\b(before interest and taxes|core business profit|operating profit)\b"),
        "operating income ebit ebitda operating margin",
    ),
    (
        re.compile(r"\b(trading fees|slippage|taxes eat returns|cost of trading)\b"),
        "trading costs transactions costs taxes execution drag",
    ),
    (
        re.compile(r"\b(index fund|just buy the market|hands off investing|passive fund)\b"),
        "passive investing index funds active management",
    ),
    (
        re.compile(r"\b(insider news|earnings surprise|announcement|private information|react to news)\b"),
        "information trading earnings announcements private information",
    ),
    (
        re.compile(r"\b(switching currencies|rupees to dollars|pesos|different currency|exchange rate)\b"),
        "currency consistency inflation nominal cash flows discount rate",
    ),
)


class QueryRewriteResult(BaseModel):
    """Result of expanding everyday learner wording into retrieval terms."""

    model_config = ConfigDict(extra="forbid")

    raw_query: str
    rewritten_query: str
    expansions: list[str] = Field(default_factory=list)
    used_llm: bool = False


def _normalize_for_match(text: str) -> str:
    lowered = text.strip().lower()
    for pattern, repl in _CONTRACTIONS:
        lowered = pattern.sub(repl, lowered)
    return lowered


def _dedupe_new_terms(raw_lower: str, phrases: Sequence[str]) -> list[str]:
    existing = set(re.findall(r"[a-z0-9&]+", raw_lower))
    added: list[str] = []
    seen: set[str] = set()
    for phrase in phrases:
        for token in re.findall(r"[a-z0-9&]+", phrase.lower()):
            if token in existing or token in seen:
                continue
            seen.add(token)
            added.append(token)
    return added


def rewrite_learner_query(
    query: str,
    *,
    concepts: Sequence[ConceptId] = (),
    llm_rewriter: Callable[[str], str | None] | None = None,
    timeout_s: float = 1.5,
) -> QueryRewriteResult:
    """Expand everyday learner questions with finance terminology for semantic/hybrid retrieval."""
    raw = query.strip()
    if not raw:
        return QueryRewriteResult(raw_query=raw, rewritten_query=raw)

    norm = _normalize_for_match(raw)
    matched_phrases = [terms for pattern, terms in _EXPANSION_RULES if pattern.search(norm)]

    used_llm = False
    if llm_rewriter is not None and not matched_phrases:
        pool = ThreadPoolExecutor(max_workers=1)
        future = pool.submit(llm_rewriter, raw)
        try:
            llm_terms = future.result(timeout=timeout_s)
            if isinstance(llm_terms, str) and llm_terms.strip():
                matched_phrases.append(llm_terms.strip())
                used_llm = True
        except (FuturesTimeoutError, Exception):
            future.cancel()
        finally:
            pool.shutdown(wait=False, cancel_futures=True)

    # Also lend subtle concept label words when the learner used zero domain words.
    if matched_phrases and concepts:
        for cid in concepts[:2]:
            slug = cid.removeprefix("concept.").replace("_", " ")
            matched_phrases.append(slug)

    new_terms = _dedupe_new_terms(norm, matched_phrases)
    if not new_terms:
        return QueryRewriteResult(raw_query=raw, rewritten_query=raw, expansions=[], used_llm=used_llm)

    rewritten = f"{raw} {' '.join(new_terms)}"
    return QueryRewriteResult(
        raw_query=raw,
        rewritten_query=rewritten,
        expansions=new_terms,
        used_llm=used_llm,
    )
