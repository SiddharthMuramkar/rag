// Shared learner-visible chrome copy. Frozen while the page workstreams run:
// each workstream keeps its own page copy in its own file under src/copy/.
// Every string here must pass assertNoJargon (see src/copy/bannedJargon.json).

export const BRAND = {
  name: "Diversified",
  homeLabel: "Diversified home",
} as const;

export const NAV = {
  mainLabel: "Main",
  home: "Home",
  lessons: "Lessons",
  howItWorks: "How it works",
  map: "Map",
  progress: "Progress",
  signIn: "Sign in",
  continueLearning: "Continue learning",
  continueShort: "Continue",
  menuOpen: "Open navigation menu",
  menuClose: "Close navigation menu",
  menuLabel: "Navigation menu",
  skipToContent: "Skip to content",
  backToLessons: "Lessons",
} as const;

export const ACCOUNT_MENU = {
  label: "Account",
  appearance: "Appearance",
  light: "Light",
  dark: "Dark",
  auto: "Auto",
  home: "Home",
  history: "History",
  unlockAll: "Unlock all lessons",
  signOut: "Sign out",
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
