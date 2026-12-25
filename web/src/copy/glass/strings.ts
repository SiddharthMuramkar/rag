// Restored Liquid Glass shared chrome copy.
// Plain English only — every string value must pass findJargon(text, CHROME_TIERS) === [].

export const BRAND = {
  name: "Diversified",
  homeLabel: "Diversified home",
} as const;

export const NAV = {
  mainLabel: "Main",
  home: "Home",
  lessons: "Lessons",
  curriculum: "Curriculum",
  howItWorks: "How it works",
  progress: "Progress",
  value: "Value a business",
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
  someone: "Your account",
  appearance: "Appearance",
  light: "Light",
  dark: "Dark",
  auto: "Auto",
  home: "Home",
  history: "History",
  unlockAll: "Unlock all lessons",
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

/** "Step 2 of 3". Both numbers are shown as given (1-based step). */
export function stepOf(n: number, total: number): string {
  return `Step ${n} of ${total}`;
}
