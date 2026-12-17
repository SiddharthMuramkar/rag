#!/usr/bin/env python3
"""Build a RAG-ready corpus from transcripts/ (YouTube captions, Damodaran).

Reads transcripts/ (never writes to it). Writes to prepared/transcripts/:
  manifest.jsonl     one row per included video (after dedupe)
  skipped.jsonl      videos with no transcript (failed / disabled / missing)
  text/<course>/*.md cleaned text (title, source, description, transcript)
  chunks.jsonl       chunks with flat, Pinecone-safe metadata
  REPORT.md          counts and checks

Pinecone metadata rules enforced (see validate()):
  flat object, values str | int | float | bool | list[str], no nulls,
  no keys starting with '$', <= 40 KB per record.
"""

import csv
import hashlib
import json
import re
import shutil
import statistics
from collections import Counter
from pathlib import Path

ROOT = Path("/Users/siddharth/Desktop/rag")
SRC = ROOT / "transcripts"
OUT = ROOT / "prepared" / "transcripts"

MAX_CHARS = 2400  # ~600 tokens at ~4 chars/token
OVERLAP_CHARS = 240  # ~60 tokens
META_LIMIT = 40 * 1024  # Pinecone: 40 KB metadata per record

FM_RE = re.compile(r"\A---\n(.*?)\n---\n", re.S)
DESC_RE = re.compile(r"^> (.*)$", re.M)
PLAIN_RE = re.compile(r"## Transcript \(plain\)\n(.*?)(?=\n## Transcript \(timestamped\)|\Z)", re.S)
TITLE_RE = re.compile(r"^# (.+)$", re.M)


def parse_frontmatter(text: str) -> dict:
    m = FM_RE.match(text)
    meta = {}
    if not m:
        return meta
    for line in m.group(1).splitlines():
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        v = v.strip()
        if v.startswith('"') and v.endswith('"'):
            try:
                v = json.loads(v)
            except json.JSONDecodeError:
                v = v[1:-1]
        meta[k.strip()] = v
    return meta


def doc_type(title: str) -> str:
    t = title.lower()
    if "quiz" in t or "exam review" in t:
        return "quiz-review"
    if "tools webcast" in t:
        return "tools-webcast"
    if "in practice" in t:
        return "in-practice-webcast"
    if re.search(r"\bsession \d", t):
        return "session"
    if re.search(r"preview|overview|final review|introduction", t):
        return "overview"
    return "other"


def plain_body(text: str) -> str:
    m = PLAIN_RE.search(text)
    return m.group(1).strip() if m else ""


def description(text: str) -> str:
    # blockquote right after the H1 = creator's YouTube description
    return "\n".join(m.group(1) for m in DESC_RE.finditer(text)).strip()


def window(text: str):
    """Word-aligned windows of <= MAX_CHARS with ~OVERLAP_CHARS overlap."""
    out, start, n = [], 0, len(text)
    while start < n:
        end = min(start + MAX_CHARS, n)
        if end < n:
            cut = text.rfind(" ", start + MAX_CHARS // 2, end)
            if cut > start:
                end = cut
        piece = text[start:end].strip()
        if piece:
            out.append(piece)
        if end >= n:
            break
        nxt = text.rfind(" ", start, end - OVERLAP_CHARS)
        start = nxt + 1 if nxt > start else end
    return out


def validate(rec: dict) -> list:
    """Return list of Pinecone-metadata violations for one chunk record."""
    errs = []
    for k, v in rec.items():
        if k.startswith("$"):
            errs.append(f"key {k} starts with $")
        if v is None:
            errs.append(f"null {k}")
        elif isinstance(v, list):
            if not all(isinstance(x, str) for x in v):
                errs.append(f"non-str list {k}")
        elif not isinstance(v, (str, int, float, bool)):
            errs.append(f"bad type {k}")
    if len(json.dumps(rec, ensure_ascii=False).encode()) > META_LIMIT:
        errs.append("record > 40KB")
    return errs


def main():
    index_rows = list(csv.DictReader((SRC / "INDEX.csv").open(encoding="utf-8")))
    index_status = {r["file"]: r["status"] for r in index_rows}

    if OUT.exists():
        shutil.rmtree(OUT)  # rebuild from scratch: no stale files
    (OUT / "text").mkdir(parents=True)

    # 1. collect docs (sorted = deterministic)
    docs, skipped, bad_fm = [], [], []
    for p in sorted(SRC.rglob("*.md")):
        rel = p.relative_to(SRC)
        if rel.name == "README.md":
            continue
        raw = p.read_text(encoding="utf-8", errors="replace")
        meta = parse_frontmatter(raw)
        if not meta.get("video_id"):
            bad_fm.append(rel.as_posix())
            continue
        title_m = TITLE_RE.search(raw)
        title = meta.get("title") or (title_m.group(1) if title_m else rel.stem)
        body = plain_body(raw)
        docs.append(
            {
                "module": rel.parts[0],
                "file": rel.name,
                "rel": rel.as_posix(),
                "video_id": meta["video_id"],
                "title": title,
                "index": meta.get("index", ""),
                "source_url": meta.get("url", ""),
                "channel": meta.get("channel", ""),
                "duration": meta.get("duration", ""),
                "description": description(raw),
                "body": body,
                "hash": hashlib.sha256(" ".join(body.split()).encode()).hexdigest(),
                "raw_path": p,
            }
        )

    # 2. failed / no-transcript videos
    for r in index_rows:
        if r["status"] != "ok":
            skipped.append(
                {
                    "course_folder": r["folder"],
                    "file": r["file"],
                    "video_id": r["video_id"],
                    "title": r["title"],
                    "status": r["status"],
                }
            )

    # 3. dedupe same video (same caption text) across course folders
    kept, by_key, dup_count, conflicts = [], {}, 0, []
    for d in docs:
        key = (d["video_id"], d["hash"])
        if key in by_key:
            by_key[key]["courses"].append(d["module"])
            dup_count += 1
            continue
        if any(k[0] == d["video_id"] for k in by_key):
            conflicts.append(d["video_id"])  # same video, different text: keep both
        d["courses"] = [d["module"]]
        by_key[key] = d
        kept.append(d)

    # 4. write text + chunks + manifest
    manifest, chunks = [], []
    per_module, per_type, chunks_per_module = Counter(), Counter(), Counter()
    for d in kept:
        dtype = doc_type(d["title"])
        text_path = OUT / "text" / d["module"] / (Path(d["file"]).stem + ".md")
        text_path.parent.mkdir(parents=True, exist_ok=True)
        header = [f"# {d['title']}", "", f"source: {d['source_url']}"]
        if d["description"]:
            header += ["", d["description"]]
        text_path.write_text(
            "\n".join(header) + "\n\n## Transcript\n\n" + d["body"] + "\n",
            encoding="utf-8",
        )

        pieces = window(" ".join(d["body"].split()))
        multi = len(d["courses"]) > 1
        for i, piece in enumerate(pieces):
            rec = {
                "id": f"transcripts/{d['module']}/{d['video_id']}#{i:04d}",
                "text": piece,
                "source_kind": "transcript",
                "module": d["module"],
                "doc_type": dtype,
                "index": d["index"],
                "title": d["title"],
                "video_id": d["video_id"],
                "source_url": d["source_url"],
                "channel": d["channel"],
                "duration": d["duration"],
                "file": d["file"],
                "chunk_no": i,
                "chunk_count": len(pieces),
            }
            if multi:
                rec["courses"] = list(d["courses"])
            chunks.append(rec)
            chunks_per_module[d["module"]] += 1

        manifest.append(
            {
                "doc_id": d["rel"],
                "module": d["module"],
                "doc_type": dtype,
                "index": d["index"],
                "title": d["title"],
                "video_id": d["video_id"],
                "source_url": d["source_url"],
                "channel": d["channel"],
                "duration": d["duration"],
                "text_path": str(text_path.relative_to(ROOT)),
                "chars": len(d["body"]),
                "chunks": len(pieces),
                "courses": d["courses"],
            }
        )
        per_module[d["module"]] += 1
        per_type[dtype] += 1

    # 5. verify Pinecone-safety
    violations = [(c["id"], validate(c)) for c in chunks]
    violations = [v for v in violations if v[1]]
    ids = [c["id"] for c in chunks]
    dup_ids = [k for k, v in Counter(ids).items() if v > 1]

    with (OUT / "manifest.jsonl").open("w", encoding="utf-8") as f:
        for row in manifest:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    with (OUT / "skipped.jsonl").open("w", encoding="utf-8") as f:
        for row in skipped:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    with (OUT / "chunks.jsonl").open("w", encoding="utf-8") as f:
        for row in chunks:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    sizes = [len(c["text"]) / 4 for c in chunks]
    third_party = Counter(d["channel"] for d in kept if d["channel"] != "Aswath Damodaran")
    lines = [
        "# Transcript corpus report",
        "",
        f"- Source md files: **{len(docs)}** (bad frontmatter: {len(bad_fm)})",
        f"- Videos included: **{len(kept)}**",
        f"- Videos skipped (no transcript): **{len(skipped)}** (see skipped.jsonl)",
        f"- Same-video duplicates across course folders merged: **{dup_count}** (courses kept in `courses`)",
        f"- Same video, different text (kept both): **{len(conflicts)}**",
        f"- Chunks: **{len(chunks)}**",
        f"- Approx tokens/chunk (chars/4): median {statistics.median(sizes):.0f}, "
        f"max {max(sizes):.0f}, min {min(sizes):.0f}",
        f"- Pinecone metadata violations: **{len(violations)}**",
        f"- Duplicate chunk ids: **{len(dup_ids)}**",
        "",
        "## Videos by module",
        *[f"- {m}: {n} videos, {chunks_per_module[m]} chunks" for m, n in sorted(per_module.items())],
        "",
        "## Videos by doc_type",
        *[f"- {t}: {n}" for t, n in per_type.most_common()],
        "",
        "## Non-Damodaran channels (check permission before upload)",
        *[f"- {c}: {n}" for c, n in third_party.most_common()],
        "",
        f"## Skipped: no transcript ({len(skipped)})",
        *[f"- {s['course_folder']}/{s['file']} [{s['status']}] {s['title']}" for s in skipped],
        "",
    ]
    (OUT / "REPORT.md").write_text("\n".join(lines), encoding="utf-8")

    print(
        f"videos={len(kept)} chunks={len(chunks)} skipped={len(skipped)} "
        f"dups_merged={dup_count} conflicts={len(conflicts)}"
    )
    print(f"pinecone_violations={len(violations)} dup_ids={len(dup_ids)} bad_fm={len(bad_fm)}")


if __name__ == "__main__":
    main()
