#!/usr/bin/env python3
"""Build a RAG-ready corpus from assets/ (Damodaran slide Markdown).

Reads assets/ (never writes to it). Writes to prepared/:
  manifest.jsonl   one row per included doc
  text/<module>/*.md  cleaned text (page markers kept, image links stripped)
  chunks.jsonl     chunks with metadata for embedding / Pinecone upsert
  REPORT.md        counts and sanity stats
"""

import hashlib
import json
import re
import shutil
import statistics
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "assets"
OUT = ROOT / "prepared"

EXCLUDE_DIRS = {"slides-legacy", "postclass-legacy"}
PAGE_RE = re.compile(r"^<!-- page (\d+) -->\s*$")
IMG_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
README_RE = re.compile(r"\]\(([^)]+\.md)\)\s*—\s*source:\s*(\S+)")

MAX_CHARS = 2400  # ~600 tokens at ~4 chars/token
OVERLAP_CHARS = 240  # ~60 tokens


def load_source_urls():
    urls = {}
    for line in (SRC / "README.md").read_text(encoding="utf-8").splitlines():
        m = README_RE.search(line)
        if m:
            urls[m.group(1)] = m.group(2)
    return urls


def doc_type(rel: Path) -> str:
    name = rel.stem.lower()
    if "soln" in name:
        return "soln"
    if "test" in name:
        return "test"
    if re.search(r"10k|10q|annual|report", name):
        return "annual-report"
    if "postclass" in rel.parts:
        return "postclass"
    if "slides" in rel.parts:
        return "slides"
    return "other"


def session_of(stem: str):
    m = re.match(r"^(?:session|ch|Session|Ch)?(\d+[A-Za-z]?)", stem)
    return m.group(1) if m else None


def clean(raw: str) -> str:
    out = []
    for line in raw.splitlines():
        if IMG_RE.search(line):
            line = IMG_RE.sub("", line)
            if not line.strip():
                continue
        out.append(line.rstrip())
    text = "\n".join(out)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip() + "\n"


def paragraphs(text: str):
    """Yield dicts {text, page, heading} split on blank lines and page markers."""
    page, heading = 1, None
    buf, buf_page, buf_heading = [], 1, None

    def flush():
        nonlocal buf
        body = "\n".join(buf).strip()
        if body:
            yield_items.append({"text": body, "page": buf_page, "heading": buf_heading})
        buf = []

    yield_items = []
    for line in text.splitlines():
        m = PAGE_RE.match(line)
        if m:
            flush()
            page = int(m.group(1))
            buf_page = page
            continue
        if not line.strip():
            flush()
            buf_page = page
            buf_heading = heading
            continue
        if line.lstrip().startswith("#"):
            heading = line.lstrip("#").strip() or heading
        if not buf:
            buf_page = page
            buf_heading = heading
        buf.append(line)
    flush()
    return yield_items


def split_long(para):
    """Split a paragraph longer than MAX_CHARS on whitespace."""
    t = para["text"]
    if len(t) <= MAX_CHARS:
        return [para]
    parts, start = [], 0
    while start < len(t):
        end = min(start + MAX_CHARS, len(t))
        if end < len(t):
            cut = t.rfind(" ", start + MAX_CHARS // 2, end)
            end = cut if cut > start else end
        parts.append({**para, "text": t[start:end].strip()})
        start = end
    return parts


def chunk(paras):
    chunks, cur, cur_len = [], [], 0

    def emit():
        chunks.append(
            {
                "text": "\n\n".join(p["text"] for p in cur),
                "page_start": cur[0]["page"],
                "page_end": cur[-1]["page"],
                "heading": cur[0]["heading"],
            }
        )

    for para in (p for raw in paras for p in split_long(raw)):
        add = len(para["text"]) + 2
        if cur and cur_len + add > MAX_CHARS:
            emit()
            tail, tail_len = [], 0
            for p in reversed(cur):
                if tail_len + len(p["text"]) > OVERLAP_CHARS:
                    break
                tail.insert(0, p)
                tail_len += len(p["text"]) + 2
            cur, cur_len = tail, tail_len
        cur.append(para)
        cur_len += add
    if cur:
        emit()
    return chunks


def main():
    urls = load_source_urls()
    curated: dict[Path, str] = {}
    if (OUT / "text").exists():
        for existing in (OUT / "text").rglob("*.md"):
            content = existing.read_text(encoding="utf-8", errors="replace")
            if "<!-- curated-backfill -->" in content:
                curated[existing.relative_to(OUT / "text")] = content
        shutil.rmtree(OUT / "text")  # rebuild from scratch: no stale files
    OUT.mkdir(exist_ok=True)
    (OUT / "text").mkdir()

    legacy_skipped = 0
    for p in SRC.rglob("*.md"):
        rel = p.relative_to(SRC)
        if rel.name == "README.md" or ".git" in rel.parts:
            continue
        if any(d in EXCLUDE_DIRS for d in rel.parts):
            legacy_skipped += 1

    manifest, all_chunks = [], []
    empty_docs, no_marker_docs, missing_url = [], [], []
    per_module = Counter()
    per_type = Counter()

    docs = []
    for p in sorted(SRC.rglob("*.md")):
        rel = p.relative_to(SRC)
        if rel.name == "README.md" or ".git" in rel.parts:
            continue
        if any(d in EXCLUDE_DIRS for d in rel.parts):
            continue
        docs.append((p, rel))

    seen_hash = {}  # sha256 -> manifest row of first copy
    dup_skipped = 0
    for p, rel in docs:
        module = rel.parts[0] if len(rel.parts) > 1 else "root"
        digest = hashlib.sha256(p.read_bytes()).hexdigest()
        if digest in seen_hash:
            seen_hash[digest].setdefault("also_in", []).append(rel.as_posix())
            dup_skipped += 1
            continue
        raw = p.read_text(encoding="utf-8", errors="replace")
        text = curated.get(rel) or clean(raw)
        pages = sum(1 for ln in raw.splitlines() if PAGE_RE.match(ln))
        dtype = doc_type(rel)
        session = session_of(rel.stem)
        src_url = urls.get(rel.as_posix())
        if src_url is None:
            missing_url.append(rel.as_posix())

        out_path = OUT / "text" / rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding="utf-8")

        alnum = len(re.sub(r"<!--.*?-->|\s", "", text))
        if alnum < 100:
            empty_docs.append(rel.as_posix())
        if pages == 0:
            no_marker_docs.append(rel.as_posix())

        row = {
            "doc_id": rel.as_posix(),
            "module": module,
            "doc_type": dtype,
            "session": session,
            "file": rel.name,
            "text_path": str(out_path.relative_to(ROOT)),
            "image_dir": str((p.parent / f"{p.stem}_assets").relative_to(ROOT))
            if (p.parent / f"{p.stem}_assets").exists()
            else None,
            "source_url": src_url,
            "pages": pages,
            "chars": len(text),
            "also_in": [],
        }
        seen_hash[digest] = row
        manifest.append(row)
        per_module[module] += 1
        per_type[dtype] += 1

        paras = paragraphs(text)
        for i, c in enumerate(chunk(paras)):
            rec = {
                "source_kind": "slides",
                "id": f"{rel.as_posix()}#{i:04d}",
                "text": c["text"],
                "module": module,
                "doc_type": dtype,
                "session": session,
                "file": rel.name,
                "source_url": src_url,
                "page_start": c["page_start"],
                "page_end": c["page_end"],
                "heading": c["heading"],
            }
            # Pinecone rejects null metadata: drop unset keys instead
            all_chunks.append({k: v for k, v in rec.items() if v is not None})

    with (OUT / "manifest.jsonl").open("w", encoding="utf-8") as f:
        for row in manifest:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    with (OUT / "chunks.jsonl").open("w", encoding="utf-8") as f:
        for row in all_chunks:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    sizes = [len(c["text"]) / 4 for c in all_chunks]  # approx tokens
    chunks_per_module = Counter(c["module"] for c in all_chunks)
    lines = [
        "# Corpus report",
        "",
        f"- Docs included: **{len(manifest)}**",
        f"- Legacy docs excluded: **{legacy_skipped}**",
        f"- Byte-identical duplicates skipped (listed in manifest `also_in`): **{dup_skipped}**",
        f"- Chunks: **{len(all_chunks)}**",
        f"- Approx tokens/chunk (chars/4): median {statistics.median(sizes):.0f}, "
        f"max {max(sizes):.0f}, min {min(sizes):.0f}",
        "",
        "## Docs by module",
        *[f"- {m}: {n} docs, {chunks_per_module[m]} chunks" for m, n in sorted(per_module.items())],
        "",
        "## Docs by type",
        *[f"- {t}: {n}" for t, n in per_type.most_common()],
        "",
        f"## Docs with no text (<100 chars) — need OCR ({len(empty_docs)})",
        *[f"- {d}" for d in empty_docs],
        "",
        f"## Docs with no page markers ({len(no_marker_docs)})",
        *[f"- {d}" for d in no_marker_docs[:50]],
        "",
        f"## Docs missing a source URL in README ({len(missing_url)})",
        *[f"- {d}" for d in missing_url[:50]],
        "",
    ]
    (OUT / "REPORT.md").write_text("\n".join(lines), encoding="utf-8")

    print(f"docs={len(manifest)} chunks={len(all_chunks)} legacy_skipped={legacy_skipped}")
    print(f"empty={len(empty_docs)} no_markers={len(no_marker_docs)} missing_url={len(missing_url)}")


if __name__ == "__main__":
    main()
