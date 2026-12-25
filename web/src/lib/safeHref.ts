// URL sanitizer allowing only absolute http(s) URLs and safe same-origin paths.

function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isAbsoluteHttpUrl(value: string): boolean {
  if (hasControlChar(value)) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function isSameOriginPath(value: string): boolean {
  if (!value.startsWith("/")) return false;
  const second = value.charAt(1);
  if (second === "/" || second === "\\") return false;
  return !hasControlChar(value);
}

/** Allows only absolute http(s) URLs and same-origin paths; rejects javascript:, data:, protocol-relative, etc. */
export function safeHref(url: string): string | undefined {
  const trimmed = url.trim();
  if (trimmed === "") return undefined;
  if (isAbsoluteHttpUrl(trimmed) || isSameOriginPath(trimmed)) return trimmed;
  return undefined;
}
