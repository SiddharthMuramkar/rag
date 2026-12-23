// Whether the backend still knows who this is. Whichever request finds out that it doesn't, one line under the header says
// so (components/auth/AuthProvider.tsx), and saying it once is enough.

/** in: as far as we know. out: it has to be said. told: they've read it and put it away. */
type SignIn = "in" | "out" | "told";

let now: SignIn = "in";
const watching = new Set<() => void>();

function turn(next: SignIn): void {
  if (next === now) return;
  now = next;
  for (const tell of watching) tell();
}

export const readSignIn = (): SignIn => now;
export function watchSignIn(tell: () => void): () => void {
  watching.add(tell);
  return () => watching.delete(tell);
}

/** The backend wants a sign-in. */
export const signedOut = (): void => { if (now === "in") turn("out"); };
/** They pressed something that can't work without one, so say it again even if they've put it away. */
export const needsSignIn = (): void => turn("out");
export const putAway = (): void => turn("told");
/** The backend knows them again, perhaps from a sign-in in another tab. */
export const signedIn = (): void => turn("in");
