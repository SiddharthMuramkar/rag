// What people read when an address leads nowhere or a page breaks: a title, one sentence and one button.
// In a file of its own because the error page is sent along with every other page, so it has to stay small.

export const LOST = {
  missingTitle: "There's no page here",
  missingText: "The link may be old, or the address may have a typo in it.",
  brokenTitle: "This page didn't load",
  brokenText: "Nothing you've done is lost.",
  again: "Try again",
  lessons: "Go to your lessons",
} as const;
