"use client";

// What someone is typing to the tutor. It survives a reload or a trip to the sign-in page, and goes when the tab is closed.

import { useCallback, useState, useSyncExternalStore } from "react";

const PREFIX = "diversified:typing:";
const nameHere = (): string => PREFIX + window.location.pathname;
const nothingToWatch = () => () => undefined;

function readDraft(): string {
  try {
    return window.sessionStorage.getItem(nameHere()) ?? "";
  } catch {
    return "";
  }
}

export function useDraft(): [string, (text: string) => void] {
  const found = useSyncExternalStore(nothingToWatch, readDraft, () => "");
  const [typed, setTyped] = useState<string | null>(null);
  const write = useCallback((text: string) => {
    setTyped(text);
    try {
      if (text) window.sessionStorage.setItem(nameHere(), text);
      else window.sessionStorage.removeItem(nameHere());
    } catch {
      // It's still on the page.
    }
  }, []);
  return [typed ?? found, write];
}

export function forgetDrafts(): void {
  for (const name of Object.keys(window.sessionStorage)) if (name.startsWith(PREFIX)) window.sessionStorage.removeItem(name);
}
