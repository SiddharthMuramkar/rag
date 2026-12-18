// Roving-focus helpers for role="menu" popovers (WAI-ARIA menu button pattern).

const FOCUSABLE_MENU_ITEM_SELECTOR = [
  "menuitem",
  "menuitemradio",
  "menuitemcheckbox",
]
  .map((role) => `[role="${role}"]:not([disabled]):not([aria-disabled="true"])`)
  .join(", ");

export function getMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

/** Index to focus for a navigation key, or null when the key is not a menu navigation key. */
export function nextMenuIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return current < 0 ? 0 : (current + 1) % count;
    case "ArrowUp":
      return current <= 0 ? count - 1 : current - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
