// What this device remembers about an open test: answers that haven't reached the server, and the question on screen.

export interface Kept {
  unsaved: Record<string, string>;
  at: number | null;
}

const key = (id: string): string => `diversified:test:${id}`;

export function readKept(id: string): Kept {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key(id)) ?? "null") as Partial<Kept> | null;
    const unsaved = Object.fromEntries(Object.entries(raw?.unsaved ?? {}).filter((pair): pair is [string, string] => typeof pair[1] === "string"));
    return { unsaved, at: Number.isInteger(raw?.at) ? (raw?.at as number) : null };
  } catch {
    return { unsaved: {}, at: null };
  }
}

export function keep(id: string, kept: Kept): void {
  try {
    window.localStorage.setItem(key(id), JSON.stringify(kept));
  } catch {
    // Private mode or a full disk. The server has everything that was saved.
  }
}

export function forget(id: string): void {
  try {
    window.localStorage.removeItem(key(id));
  } catch {
    // Nothing was kept, then.
  }
}
