// Words shared by every page. Each page keeps its own in its own file under src/copy/.
// Every string here must pass assertNoJargon (see src/copy/bannedJargon.json).

export const BRAND = {
  name: "Diversified",
  homeLabel: "Diversified home",
} as const;

export const NAV = {
  mainLabel: "Main",
  lessons: "Lessons",
  progress: "Progress",
  signIn: "Sign in",
  skipToContent: "Skip to content",
  backToLessons: "Lessons",
} as const;

export const ACCOUNT_MENU = {
  label: "Account menu",
  /** For someone whose account has no name and no address we can show. */
  someone: "Your account",
  appearance: "Appearance",
  light: "Light",
  dark: "Dark",
  signOut: "Sign out",
  signedOut: "You've been signed out. Your answers are safe. Sign in and you'll come straight back here.",
  dismiss: "Dismiss",
} as const;

export const ERRORS = {
  generic: "Something went wrong. Please try again.",
  signInRequired: "Please sign in to continue.",
  unreachable: "We couldn't reach the lesson service. Please try again in a moment.",
  lessonLocked: "This lesson isn't open yet.",
  notFound: "We couldn't find what you were looking for.",
} as const;

export type BrandStrings = typeof BRAND;
export type NavStrings = typeof NAV;
export type AccountMenuStrings = typeof ACCOUNT_MENU;
export type ErrorStrings = typeof ERRORS;
export type ErrorMessage = ErrorStrings[keyof ErrorStrings];

/** "Step 3 of 8". Both numbers are shown as given (1-based step). */
export function stepOf(n: number, total: number): string {
  return `Step ${n} of ${total}`;
}
