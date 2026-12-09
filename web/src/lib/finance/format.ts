// Number formatting for finance widgets. Locale fixed to en-US so SSR and client output match.

const formatters = new Map<number, Intl.NumberFormat>();

function formatterFor(maximumFractionDigits: number): Intl.NumberFormat {
  let formatter = formatters.get(maximumFractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", {
      maximumFractionDigits,
      minimumFractionDigits: 0,
    });
    formatters.set(maximumFractionDigits, formatter);
  }
  return formatter;
}

/** "1,234.57" style. Negative zero (also after rounding) prints as "0". Non-finite values print as an em dash. */
export function formatNumber(value: number, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const text = formatterFor(maximumFractionDigits).format(value);
  return text === "-0" ? "0" : text;
}
