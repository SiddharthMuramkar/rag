// Every word on the public pages: home, the lesson list and sign-in. Privacy and terms are in legal.ts.
// Course, lesson and step titles are not here. They come from the lessons themselves.

export const DISCLAIMER = "Financial education only — not investment advice.";
export const ATTRIBUTION =
  "Based on Prof. Aswath Damodaran's publicly available NYU Stern classes. Not affiliated with or endorsed by Prof. Damodaran or NYU.";

export const SITE_DESCRIPTION =
  "Learn finance from zero. 7 courses and 163 short lessons, each with pictures you can play with, based on Prof. Aswath Damodaran's public NYU Stern classes.";

/** In the browser's tab, on the home page and wherever a page has no title of its own. */
export const SITE_TITLE = "Diversified · Learn finance from zero";

export const SITE = {
  courses: "Courses",
  yourLessons: "Your lessons",
  start: "Start lesson 1",
  back: "Back to your lessons",
  darkMode: "Dark mode",
  footerLabel: "About this site",
} as const;

export const HOME = {
  /** One phrase to a line, so it never breaks in the middle of one. */
  title: ["Never read a", "balance sheet?", "Start here."],
  lead: "Learn how money and businesses work, from zero. Each idea comes with a picture you can play with and a question about it. Nobody will tell you what to buy.",
  tryFirst: "You won't need a card. Or try part of a lesson first, right here, without signing in.",
  stage: "Say you've opened a small clinic, and bought it a scanner.",

  insideTitle: ["That's one step.", "A lesson has three."],
  insideLast: "By the third step it's Coca-Cola's money you're following, and you already know how to read the picture.",
  insideTest: "After that there's a short test, if you want one.",
  stuckTitle: "Stuck? Say so.",
  stuckNote: "You get the same idea in different words. You can also ask the tutor anything. It's an AI, so now and then it's wrong.",

  coursesTitle: "Seven courses, and the question each one answers",
  allLessons: (lessons: number) => `See all ${lessons} lessons`,

  sourceTitle: "Where it comes from",
  source:
    "The lessons are based on the finance classes that Prof. Aswath Damodaran teaches at New York University (NYU) and shares online for anyone to watch. We keep his order and his reasoning, and swap the long lecture for small steps.",
  sourceLinkBefore: "He isn't part of Diversified, and neither is NYU. You'll find the originals on ",
  sourceLink: "his own site",
  limitsTitle: "What it won't do",
  limits:
    "Nobody here will tell you what to buy or sell, and that includes the tutor. What you learn should make you harder to fool.",

  askedTitle: "You might be wondering",
  asked: [
    {
      question: "Does it cost anything?",
      answer: "Nothing here asks you for money today, and there's no payment page.",
    },
    {
      question: "Do I need to be good with numbers?",
      answer: "No. The pictures do the sums for you. You move something and watch what changes.",
    },
    {
      question: "What if I get an answer wrong?",
      answer: "You find out why straight away, and you can try again.",
    },
    {
      question: "How much time does it take?",
      answer: "About eight minutes a lesson. Stop whenever you like. It keeps your place.",
    },
    {
      question: "Why do I have to sign in?",
      answer: "So it can keep your place. We never sell your name or email address.",
    },
  ],

  lastNote: "That's where lesson 1 begins.",
} as const;

/** How many lessons a course has, in words. */
export const lessonCount = (n: number): string => `${n} ${n === 1 ? "lesson" : "lessons"}`;

export const COURSES_PAGE = {
  metaTitle: (lessons: number) => `All ${lessons} lessons · Diversified`,
  metaDescription: (lessons: number) =>
    `Seven finance courses and ${lessons} lessons for beginners, each with the everyday question it answers.`,
  title: (lessons: number) => `All ${lessons} lessons`,
  shareTitle: (lessons: number) => ["Seven courses,", `${lessons} lessons.`],
  lead: "Seven courses, in the order to take them. Open a lesson to see the three things it covers.",
  jump: "Go to a course",
  open: "Open this lesson",
} as const;

export const FOOTER = {
  privacy: "Privacy",
  terms: "Terms",
} as const;

export const LOGIN = {
  metaDescription: "Sign in to Diversified to start learning and keep your progress.",
  heading: "Sign in to Diversified",
  welcome: "It's how we keep your place. We get your name and email address from Google, and we never sell them.",
  google: "Continue with Google",
  redirecting: "Redirecting to Google…",
  agree: { prefix: "By continuing, you agree to our", join: "and" },
  errors: {
    auth_unconfigured: "Sign-in isn't available right now. Please try again later.",
    oauth_cancelled: "Google sign-in was canceled. Try again whenever you're ready.",
    session_expired: "Sign-in took too long and timed out. Please try again.",
    oauth_failed: "We couldn't open Google sign-in. Please try again.",
    auth_failed: "We couldn't finish signing you in. Please try again.",
    network: "We couldn't connect. Check your internet connection and try again.",
  },
} as const;
