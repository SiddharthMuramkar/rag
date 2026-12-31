#!/usr/bin/env python3
"""Slice 0 LithosAI strict-grammar and latency probe for LeanBreakdown6 (SPEC-v4 §6.1, §12.1)."""

import argparse
import asyncio
import json
import os
import sys
import time
from collections.abc import Awaitable, Callable, Sequence
from pathlib import Path
from typing import Any, Literal

import pydantic_ai as pai
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider

from agent.adapters.profiles import _LithosJsonSchemaTransformer, lithos_model_profile
from agent.adapters.provider_factory import build_model_settings
from agent.ports import DEFAULT_LITHOS_BASE_URL, LITHOS_FLASH_ULTRA, LITHOS_KIMI_PRO_ULTRA, ModelSiteConfig
from core.domain.scene_breakdown import BreakdownScene, BreakdownTutorOutput
from core.domain.scene_breakdown_compile import breakdown_to_scene
from core.lessons import load_lesson_file
from core.scene.state import describe_scene
from core.scene.validate import validate_breakdown
from core.scene.validate_math import validate_breakdown_math

ROOT = Path(__file__).resolve().parents[1]
PROMPT_PATH, DEFAULT_OUT = ROOT / "classroom/prompts/breakdown_v1.md", ROOT / "eval/reports/lithos_breakdown_probe.json"
_SAY_D = {"title": "x", "view": {"kind": "cards", "cards": [{"title": "x", "big": "x"}] * 2}, "say": [{"text": "x"}]}
_SAY_SCENE = breakdown_to_scene(BreakdownScene.model_validate(_SAY_D))
Case = tuple[str, str, int, str, bool, str]
Fn = Callable[..., Awaitable[tuple[BreakdownTutorOutput, int, int]]]
PROBE_CASES: tuple[Case, ...] = (
    ("c01_1_01_s1", "1_01", 1, "bridge", False, "Why did $18,000 profit leave less cash?"),
    ("c02_1_02_s2", "1_02", 2, "timeline", False, "How does spreading the $15,000 scanner cost work?"),
    ("c03_1_04_s2", "1_04", 2, "bars", False, "Why can fast growth raise profit while draining cash?"),
    ("c04_1_04_s3", "1_04", 3, "bridge", False, "How can the owner take $130,000 on $120,000 profit?"),
    ("c05_1_05_s1", "1_05", 1, "towers", False, "Why is a five-year rent lease like a bank loan?"),
    ("c06_1_06_s2", "1_06", 2, "cards", False, "How can a $5 sandwich slice beat a $12 jeweler slice?"),
    ("c07_4_13_s1", "4_13", 1, "receipt", False, "How do tax savings cut $1,800 loan interest to $1,350?"),
    ("c08_4_13_s2", "4_13", 2, "towers", False, "Why do old accounts make money look cheaper today?"),
    ("c09_1_01_s1_lost", "1_01", 1, "bridge", True, "I still don't get why $18,000 profit leaves less cash."),
    ("c10_1_05_s1_lost", "1_05", 1, "towers", True, "I'm still lost why rent counts as debt without a loan."),
    ("c11_4_13_s1_lost", "4_13", 1, "receipt", True, "I still don't see why the loan costs $1,350 not $1,800."),
    ("c12_4_13_s3_lost", "4_13", 3, "cards", True, "I'm lost why one movie looks like 8% and 9.2% at once."),
)


def site_for(lost: bool, base_url: str = DEFAULT_LITHOS_BASE_URL) -> ModelSiteConfig:
    eff: Literal["none", "medium"] = "medium" if lost else "none"
    m, tok, to = (LITHOS_KIMI_PRO_ULTRA, 4096, 40.0) if lost else (LITHOS_FLASH_ULTRA, 2400, 18.0)
    kw: dict[str, Any] = {"provider": "lithos", "base_url": base_url, "api_key_env": "LITHOSAI_API_KEY"}
    return ModelSiteConfig(**kw, model_id=m, max_tokens=tok, timeout_s=to, reasoning_effort=eff)


def check_schema_compilation() -> dict[str, Any]:
    def nodes(x: object) -> list[dict[str, Any]]:
        if isinstance(x, dict):
            return [x, *(n for v in x.values() for n in nodes(v))]
        return [n for v in x for n in nodes(v)] if isinstance(x, list) else []

    def depth(n: object, d: dict[str, Any], seen: frozenset[str] = frozenset()) -> int:
        if not isinstance(n, dict):
            return max((depth(x, d, seen) for x in n), default=0) if isinstance(n, list) else 0
        if isinstance(r := n.get("$ref"), str) and (k := r.rsplit("/", 1)[-1]) in d and k not in seen:
            return depth(d[k], d, seen | {k})
        if isinstance(p := n.get("properties"), dict):
            return 1 + max((depth(v, d, seen) for v in p.values()), default=0)
        return max((depth(n[k], d, seen) for k in ("items", "anyOf", "oneOf", "allOf") if k in n), default=0)

    out: dict[str, Any] = {}
    for name, cls in (("stock", OpenAIJsonSchemaTransformer), ("lithos", _LithosJsonSchemaTransformer)):
        tr = cls(BreakdownTutorOutput.model_json_schema(), strict=True)
        sc = tr.walk()
        ns, defs = nodes(sc), sc["$defs"] if isinstance(sc.get("$defs"), dict) else {}
        ps = [n for n in ns if isinstance(n.get("properties"), dict)]
        res = {k: sum(k in n for n in ns) for k in ("const", "pattern", "minItems", "maxItems")}
        sz = len(json.dumps(sc, separators=(",", ":")).encode())
        miss, emp = sum(n.get("additionalProperties") is not False for n in ps), sum(not n for n in ns)
        m: dict[str, Any] = {"strict": bool(tr.is_strict_compatible), "bytes": sz, "defs": len(defs)}
        m |= {"props": sum(len(n["properties"]) for n in ps), "depth": depth(sc, defs), "residual": res}
        out[name] = {**m, "missing_addl_props_false": miss, "empty_nodes": emp}
    ok = all(m["strict"] and m["props"] <= 80 and m["depth"] <= 5 and not m["empty_nodes"] for m in out.values())
    ok = ok and all(not m["missing_addl_props_false"] for m in out.values())
    return {"passed": ok and not sum(out["lithos"]["residual"].values()), **out}


def load_case_context(case: Case, prompt: str) -> tuple[str, frozenset[str], list[str]]:
    _, code, st, _, lost, q = case
    les = load_lesson_file(next((ROOT / "content/lessons").glob(f"{code}_*.json")))
    step = les.steps[st - 1]
    ab = [a for s in les.steps[:st] if s.formula for a in s.formula.introduced_abbreviations]
    al = frozenset() if st == 1 else frozenset(ab)
    pg = "\n".join([f'Title: "{step.title}"', *step.opening, describe_scene(step.scene), f"Notes: {step.notes}"])
    t = "Learner is stuck twice; use a simpler breakdown." if lost else "Learner tapped Break this down."
    ids = ", ".join(sorted(al)) or "none yet"
    u = f"<page>\n{pg}\n</page>\n<ideas>{ids}</ideas>\n<this_turn>{t}</this_turn>\n<learner_message>{q}</learner_message>"
    return u, al, [*step.opening, step.simpler, step.notes, prompt, q]


def validate_output(out: BreakdownTutorOutput, allowed: frozenset[str], g: Sequence[str]) -> list[str]:
    kw: dict[str, Any] = {"say_paragraphs": out.say, "allowed_abbreviations": allowed}
    scene, err = validate_breakdown(out.breakdown) if out.breakdown is not None else (None, [])
    if scene is not None:
        return [i.code for i in validate_breakdown_math(scene, grounding_texts=g, **kw)]
    pre = ["missing_breakdown"] if out.breakdown is None else [i.code for i in err]
    return [*pre, *(i.code for i in validate_breakdown_math(_SAY_SCENE, **kw))]


def evaluate_gates(results: Sequence[dict[str, Any]]) -> dict[str, Any]:
    n, ok200 = len(results), sum(r["http_status"] == 200 for r in results)
    valid, req = sum(bool(r["first_attempt_valid"]) for r in results), (9 * n + 9) // 10 if n else 1
    fl = [r for r in results if r["model_id"] == LITHOS_FLASH_ULTRA]
    tt, lt = [sorted(int(r[k]) for r in fl if r[k] is not None) for k in ("ttft_ms", "latency_ms")]
    p50, p90 = (tt[(len(tt) - 1) // 2] if tt else None), (lt[(9 * len(lt) - 1) // 10] if lt else None)
    f_ok = bool(fl) and len(tt) == len(fl) == len(lt) and p50 is not None and p90 is not None
    f_ok = f_ok and (p50 or 0) <= 1500 and (p90 or 0) <= 4500
    cs = [(r["step"], set(r["issue_codes"])) for r in results]
    inv = {"step1_untaught_acronyms": sum(st == 1 and "untaught_abbreviation" in c for st, c in cs)}
    inv["rounding_mismatches"] = sum(bool({"receipt_rounding", "towers_rounding"} & c) for _, c in cs)
    inv["too_many_controls"] = sum("too_many_controls" in c for _, c in cs)
    inv["law5_violations"] = sum(bool({"law5_paragraph", "law5_takeaway"} & c) for _, c in cs)
    gates: dict[str, dict[str, Any]] = {
        "http_200": {"passed": n > 0 and ok200 == n, "ok_count": ok200, "total": n},
        "first_attempt_valid": {"passed": n > 0 and valid >= req, "valid": valid, "required": req, "total": n},
        "flash_latency": {"passed": f_ok, "p50_ttft_ms": p50, "p90_latency_ms": p90},
        "safety_invariants": {"passed": not sum(inv.values()), **inv},
    }
    return {"passed": all(bool(g["passed"]) for g in gates.values()), "gates": gates}


def run_dry_run() -> dict[str, Any]:
    schema, prompt = check_schema_compilation(), PROMPT_PATH.read_text(encoding="utf-8").strip()
    ctx = {c[0]: load_case_context(c, prompt) for c in PROBE_CASES}
    ex = [b.split("\n```", 1)[0] for b in prompt.split("```json\n")[1:]]
    checks: list[dict[str, Any]] = []
    for cid, say, raw in (("c07_4_13_s1", "Local snapshot.", ex[0]), ("c01_1_01_s1", "Cash waits.", ex[1])):
        out = BreakdownTutorOutput.model_validate({"say": [say], "breakdown": json.loads(raw)})
        err, v = validate_output(out, ctx[cid][1], ctx[cid][2]), out.breakdown.view.kind if out.breakdown else None
        checks.append({"case_id": cid, "view": v, "valid": not err, "issues": err})
    ok = bool(schema["passed"]) and bool(prompt) and len(ctx) == 12
    ok = ok and len(checks) >= 2 and all(c["valid"] for c in checks)
    res = {"mode": "dry_run", "passed": ok, "schema": schema, "prompt_chars": len(prompt), "cases_loaded": len(ctx)}
    return {**res, "sample_validations": checks}


async def run_live_probe(*, api_key: str, base_url: str, out_path: Path, caller: Fn | None = None) -> dict[str, Any]:
    prompt, use_l, s400, rows = PROMPT_PATH.read_text(encoding="utf-8").strip(), False, False, []
    ag = pai.Agent(output_type=pai.NativeOutput(BreakdownTutorOutput, strict=True), instructions=prompt, retries=0)

    async def _call(c: Case, site: ModelSiteConfig, u: str, use_lithos: bool) -> tuple[BreakdownTutorOutput, int, int]:
        if caller is not None:
            return await caller(c, prompt, u, api_key=api_key, base_url=base_url, use_lithos=use_lithos)
        prof = lithos_model_profile(use_lithos_transformer=use_lithos)
        prov = OpenAICompatibleProvider("lithosai", base_url=base_url, api_key=api_key, profile=prof)
        t0, ttft, out = time.perf_counter(), None, None
        m = OpenAIChatModel(site.model_id, provider=prov, profile=prof)
        cfg = build_model_settings(site, disable_sdk_retries=True)
        async with ag.run_stream_events(u, model=m, model_settings=cfg) as events:
            async for ev in events:
                p = getattr(ev, "part", None) if isinstance(ev, pai.PartStartEvent) else getattr(ev, "delta", None)
                if ttft is None and isinstance(p, (pai.TextPart, pai.TextPartDelta)):
                    if getattr(p, "content", "") or getattr(p, "content_delta", ""):
                        ttft = max(0, int((time.perf_counter() - t0) * 1000))
                elif isinstance(ev, pai.AgentRunResultEvent):
                    out = ev.result.output
        lat = max(0, int((time.perf_counter() - t0) * 1000))
        if out is None:
            raise RuntimeError("stream ended without BreakdownTutorOutput")
        return out, lat if ttft is None else ttft, lat

    for c in PROBE_CASES:
        u, al, g = load_case_context(c, prompt)
        site = site_for(c[4], base_url)
        row: dict[str, Any] = {"case_id": c[0], "step": c[2], "expected_view": c[3], "model_id": site.model_id}
        try:
            try:
                out, ttft, lat = await _call(c, site, u, use_l)
            except pai.ModelHTTPError as e:
                if e.status_code != 400 or use_l:
                    raise
                s400 = use_l = True
                out, ttft, lat = await _call(c, site, u, True)
            err, v = validate_output(out, al, g), (out.breakdown.view.kind if out.breakdown else None)
            row |= {"actual_view": v, "http_status": 200, "ttft_ms": ttft, "latency_ms": lat, "error": None}
            row |= {"first_attempt_valid": not err, "issue_codes": err}
        except Exception as e:
            st = e.status_code if isinstance(e, pai.ModelHTTPError) else None
            row |= {"actual_view": None, "http_status": st, "ttft_ms": None, "latency_ms": None}
            row |= {"first_attempt_valid": False, "issue_codes": [type(e).__name__], "error": str(e)[:300]}
        rows.append({**row, "transformer": "_LithosJsonSchemaTransformer" if use_l else "OpenAIJsonSchemaTransformer"})
    tr = "_LithosJsonSchemaTransformer" if s400 else "OpenAIJsonSchemaTransformer"
    report = {"mode": "live", "base_url": base_url, "stock_http_400": s400, "recommended_transformer": tr}
    report |= {"schema": check_schema_compilation(), **evaluate_gates(rows), "cases": rows}
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main(argv: Sequence[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Slice 0 LithosAI LeanBreakdown6 probe.")
    g = p.add_mutually_exclusive_group()
    g.add_argument("--dry-run", action="store_true")
    g.add_argument("--confirm-live-spend", action="store_true")
    p.add_argument("--out", type=Path, default=DEFAULT_OUT)
    a = p.parse_args(argv)
    if a.dry_run:
        out = run_dry_run()
    elif not a.confirm_live_spend or not (key := os.getenv("LITHOSAI_API_KEY", "").strip()):
        msg = "LITHOSAI_API_KEY missing" if a.confirm_live_spend else "pass --dry-run or --confirm-live-spend"
        print(f"Refusing live spend: {msg}.", file=sys.stderr)
        return 2
    else:
        url = os.getenv("LITHOSAI_BASE_URL", "").strip() or DEFAULT_LITHOS_BASE_URL
        rep = asyncio.run(run_live_probe(api_key=key, base_url=url, out_path=a.out))
        out = {k: rep[k] for k in ("mode", "passed", "stock_http_400", "recommended_transformer", "gates")}
    print(json.dumps(out, indent=2))
    return 0 if out["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
