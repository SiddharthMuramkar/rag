// Pure citation normalization and client-side sanitization.
// Zero runtime dependencies (type-only imports) so Lesson Room modules stay strictly under the 200 KB JS budget.

import type { ClassroomTurn } from "@/generated/classroom";
import type { SourceKind, SourceRef } from "@/generated/domain";

export interface CitedSourceItem {
  key: string;
  sourceKind: SourceKind;
  title: string;
  locator: string;
  excerpt: string | null;
}

export type SourceEntry =
  | (Omit<CitedSourceItem, "excerpt"> & { excerpt?: string | null })
  | SourceRef;

const URL_OR_PATH_RE =
  /https?:\/\/\S+|youtu\.be\/\S+|youtube(?:-nocookie)?\.com\S*|prepared\/text\/\S+/gi;
const VIDEO_TS_RE =
  /(?:\[|~)\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\]?|\b\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\b/g;
const BARE_TS_SEGMENT_RE = /^\d{1,2}:\d{2}$/;

function isRawSourceRef(entry: SourceEntry): entry is SourceRef {
  return "source_kind" in entry;
}

/** Deterministic non-cryptographic hash so internal chunk IDs never appear in client keys or DOM. */
function stableId(raw: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `ref-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Strips URLs, YouTube links, repo paths, and video timestamps on the client as a defense-in-depth
 * companion to classroom/citations.py.
 */
export function sanitizeClientText(text: string): string {
  const stripped = text
    .replace(URL_OR_PATH_RE, " ")
    .replace(VIDEO_TS_RE, " ")
    .replace(/\(\s*\)/g, " ");
  if (stripped.includes("·")) {
    const parts = stripped
      .split("·")
      .map((part) => part.replace(/\s+/g, " ").replace(/^[\s·\-–|]+|[\s·\-–|]+$/g, ""))
      .filter((part) => part.length > 0 && !BARE_TS_SEGMENT_RE.test(part));
    return parts.join(" · ");
  }
  const flat = stripped.replace(/\s+/g, " ").replace(/\s+([.,;!?])/g, "$1").trim();
  if (BARE_TS_SEGMENT_RE.test(flat)) return "";
  return flat.replace(/^[·\-–|:\s]+|[·\-–|\s]+$/g, "").trim();
}

/**
 * Deduplicates and normalizes raw or pre-normalized source entries with deterministic non-index keys,
 * ensuring internal identifiers and video URLs/timestamps never reach the DOM.
 */
export function normalizeSourceRefs(
  entries?: readonly SourceEntry[] | null,
): CitedSourceItem[] {
  if (!entries || entries.length === 0) return [];
  const seen = new Set<string>();
  const items: CitedSourceItem[] = [];

  for (const entry of entries) {
    if (!entry) continue;
    const raw = isRawSourceRef(entry);
    const sourceKind = raw ? entry.source_kind : entry.sourceKind;
    const title = sanitizeClientText(entry.title ?? "");
    const locator = sanitizeClientText(entry.locator ?? "");
    if (!title && !locator) continue;

    const finalTitle = title || "Course note";
    const fallbackKey = `${sourceKind}::${finalTitle}::${locator}`;
    const rawChunkId = raw ? entry.chunk_id?.trim() ?? "" : "";
    const existingStableKey = !raw && entry.key?.startsWith("ref-") ? entry.key : "";
    const key = rawChunkId ? stableId(rawChunkId) : existingStableKey || fallbackKey;

    if (seen.has(key)) continue;
    seen.add(key);

    const rawExcerpt = sourceKind === "lab_guide" ? "" : sanitizeClientText(entry.excerpt ?? "");

    items.push({
      key,
      sourceKind,
      title: finalTitle,
      locator,
      excerpt: rawExcerpt || null,
    });
  }

  return items;
}

/**
 * Collects and deduplicates cited course sources across lesson turns,
 * newest turn first, stripping internal identifiers before rendering.
 */
export function collectCitedSources(
  turns: readonly Pick<ClassroomTurn, "sources">[],
): CitedSourceItem[] {
  const ordered: SourceRef[] = [];

  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (!turn?.sources) continue;
    for (const ref of turn.sources) {
      ordered.push(ref);
    }
  }

  return normalizeSourceRefs(ordered);
}
