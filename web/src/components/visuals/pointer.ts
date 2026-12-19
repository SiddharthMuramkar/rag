import type {
  AnnotationBinding,
  ComputedBinding,
  DataModelValue,
  InputBinding,
} from "@/generated/visuals";

const DATA_PATH_RE = /^\/(?:inputs|computed|annotations)\/[A-Za-z0-9_~.-]+(?:\/[A-Za-z0-9_~.-]+)*$/;
const COMPUTED_PATH_RE = /^\/computed\/[A-Za-z0-9_~.-]+(?:\/[A-Za-z0-9_~.-]+)*$/;
const INPUT_PATH_RE = /^\/inputs\/[A-Za-z0-9_~.-]+(?:\/[A-Za-z0-9_~.-]+)*$/;
const ANNOTATION_PATH_RE = /^\/annotations\/[A-Za-z0-9_~.-]+(?:\/[A-Za-z0-9_~.-]+)*$/;

/** Prototype-pollution segments rejected anywhere in RFC 6901 pointers. */
export const FORBIDDEN_POINTER_SEGMENTS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

export function hasForbiddenPointerSegment(segments: readonly string[]): boolean {
  return segments.some((segment) => FORBIDDEN_POINTER_SEGMENTS.has(segment));
}

function hasForbiddenRawPathSegment(path: string): boolean {
  if (!path.startsWith("/")) return false;
  for (const raw of path.slice(1).split("/")) {
    const decoded = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (FORBIDDEN_POINTER_SEGMENTS.has(raw) || FORBIDDEN_POINTER_SEGMENTS.has(decoded)) {
      return true;
    }
  }
  return false;
}

export function isValidDataModelPath(path: string): boolean {
  return DATA_PATH_RE.test(path) && !hasForbiddenRawPathSegment(path);
}

export function isComputedPath(path: string): boolean {
  return COMPUTED_PATH_RE.test(path) && !hasForbiddenRawPathSegment(path);
}

export function isInputPath(path: string): boolean {
  return INPUT_PATH_RE.test(path) && !hasForbiddenRawPathSegment(path);
}

export function isAnnotationPath(path: string): boolean {
  return ANNOTATION_PATH_RE.test(path) && !hasForbiddenRawPathSegment(path);
}

/** Decode an RFC 6901 JSON Pointer into unescaped reference tokens (~1 -> /, then ~0 -> ~). */
export function parseJsonPointer(pointer: string): string[] {
  if (pointer === "") return [];
  if (!pointer.startsWith("/")) {
    throw new Error(`Invalid RFC 6901 JSON Pointer "${pointer}": must start with "/".`);
  }
  const rawSegments = pointer.slice(1).split("/");
  const decodedSegments = rawSegments.map((segment) =>
    segment.replace(/~1/g, "/").replace(/~0/g, "~"),
  );
  if (hasForbiddenPointerSegment(rawSegments) || hasForbiddenPointerSegment(decodedSegments)) {
    throw new Error(`Forbidden RFC 6901 JSON Pointer segment in "${pointer}".`);
  }
  return decodedSegments;
}

/** Encode reference tokens into a canonical RFC 6901 JSON Pointer string. */
export function encodeJsonPointer(segments: readonly string[]): string {
  if (segments.length === 0) return "";
  if (hasForbiddenPointerSegment(segments)) {
    throw new Error("Forbidden RFC 6901 JSON Pointer segment.");
  }
  return `/${segments.map((seg) => seg.replace(/~/g, "~0").replace(/\//g, "~1")).join("/")}`;
}

/**
 * Resolve an RFC 6901 pointer (absolute `/...` or relative with `basePath`) against a
 * surface data model map. Supports exact pointer lookup and array-index traversal
 * (e.g. `/computed/series/1` into an array stored at `/computed/series`).
 */
export function resolvePointer(
  dataModel: ReadonlyMap<string, DataModelValue>,
  pointer: string,
  basePath?: string,
): DataModelValue | undefined {
  const absolutePath = pointer.startsWith("/")
    ? pointer
    : basePath
      ? `${basePath.replace(/\/$/, "")}/${pointer.replace(/^\//, "")}`
      : `/${pointer}`;

  if (hasForbiddenRawPathSegment(absolutePath)) {
    return undefined;
  }

  if (dataModel.has(absolutePath)) {
    return dataModel.get(absolutePath);
  }

  // Support array index traversal when a parent pointer stores a VisualScalar[].
  let segments: string[];
  try {
    segments = parseJsonPointer(absolutePath);
  } catch {
    return undefined;
  }
  if (segments.length >= 2) {
    const lastToken = segments[segments.length - 1];
    if (/^(?:0|[1-9][0-9]*)$/.test(lastToken)) {
      const parentPath = encodeJsonPointer(segments.slice(0, -1));
      const parentValue = dataModel.get(parentPath);
      if (Array.isArray(parentValue)) {
        const index = Number(lastToken);
        return index >= 0 && index < parentValue.length ? parentValue[index] : undefined;
      }
    }
  }

  return undefined;
}

/** Resolve a read-only `/computed/*` binding; returns undefined if the path escapes `/computed/*`. */
export function resolveComputed(
  dataModel: ReadonlyMap<string, DataModelValue>,
  binding: ComputedBinding,
): DataModelValue | undefined {
  const path = binding["@path"];
  if (!isComputedPath(path)) return undefined;
  return resolvePointer(dataModel, path);
}

/** Resolve a learner-editable `/inputs/*` binding; returns undefined if outside `/inputs/*`. */
export function resolveInput(
  dataModel: ReadonlyMap<string, DataModelValue>,
  binding: InputBinding,
): DataModelValue | undefined {
  const path = binding["@path"];
  if (!isInputPath(path)) return undefined;
  return resolvePointer(dataModel, path);
}

/** Resolve a Tutor-owned `/annotations/*` binding; returns undefined if outside `/annotations/*`. */
export function resolveAnnotation(
  dataModel: ReadonlyMap<string, DataModelValue>,
  binding: AnnotationBinding,
): DataModelValue | undefined {
  const path = binding["@path"];
  if (!isAnnotationPath(path)) return undefined;
  return resolvePointer(dataModel, path);
}

/** Extract a finite numeric value from a resolved data model entry, or null if non-numeric. */
export function asFiniteNumber(value: DataModelValue | undefined): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

function formatNumberCore(value: number, maxFractionDigits: number, minFractionDigits = 0): string {
  if (Math.abs(value) >= 1e15) {
    return value.toExponential(2);
  }
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: minFractionDigits,
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

/** Format any VisualScalar or VisualScalar[] deterministically with optional unit suffix/prefix. */
export function formatVisualValue(
  value: DataModelValue | undefined,
  unit?: string | null,
): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const items = value.filter((item) => item !== null && item !== undefined).map(String);
    return items.length > 0 ? items.join(", ") : "—";
  }
  if (!Number.isFinite(value)) return "—";

  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const trimmedUnit = unit?.trim() ?? "";

  if (trimmedUnit === "$") {
    const isWhole = Number.isInteger(abs);
    const digits = isWhole ? 0 : 2;
    return `${sign}$${formatNumberCore(abs, digits, digits)}`;
  }

  if (trimmedUnit.startsWith("$") && trimmedUnit.length > 1) {
    const scaleSuffix = trimmedUnit.slice(1);
    const maxFrac = Number.isInteger(abs) ? 0 : 1;
    return `${sign}$${formatNumberCore(abs, maxFrac)}${scaleSuffix}`;
  }

  if (trimmedUnit === "%") {
    const maxFrac = abs >= 100 && Number.isInteger(abs) ? 0 : 1;
    return `${sign}${formatNumberCore(abs, maxFrac)}%`;
  }

  if (trimmedUnit === "x" || trimmedUnit === "×") {
    return `${sign}${formatNumberCore(abs, 1)}${trimmedUnit}`;
  }

  const base = Number.isInteger(abs)
    ? formatNumberCore(abs, 0)
    : formatNumberCore(abs, 2);

  return trimmedUnit ? `${sign}${base} ${trimmedUnit}` : `${sign}${base}`;
}
