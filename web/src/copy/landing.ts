// Learner-visible copy for the public pages: landing (/), sign-in, privacy and terms.
// Plain English only: "lesson" not "session", "picture" not "widget", "short test" not
// "assessment". Course-authored text (class and lesson titles, lesson excerpts) is NOT
// here; it comes from the generated outline or the cited lesson content.

export const START_HREF = "/login?returnTo=%2Flearn";
export const COURSE_ANCHOR = "#course";

export const DISCLAIMER = "Financial education only — not investment advice.";
export const ATTRIBUTION =
  "Based on Prof. Aswath Damodaran's publicly available NYU Stern classes. Not affiliated with or endorsed by Prof. Damodaran or NYU.";

export const SITE_DESCRIPTION =
  "Learn finance from zero, step by step: short plain-English lessons, pictures you can play with, a tutor that answers your questions, and short tests that confirm you've got it.";

export const HERO = {
  title: "Understand money, business and value — one step at a time.",
  lead: "Short lessons in plain English, pictures you can play with, a tutor you can ask, and a quick check before you move on. No background needed.",
  primaryCta: "Start learning",
  secondaryCta: "See what you'll learn",
} as const;

export const SHOWCASE = {
  label: "A quick look inside a lesson",
  chaptersLabel: "Parts of the tour",
  pauseLabel: "Pause the tour",
  lessonSays: "The lesson says",
  simpler: "Put more simply",
  quickCheck: "Quick check",
  answerHint: "You answer in your own words, and the tutor tells you how you did.",
  fromClassBefore: "From the",
  fromClassAfter: "class",
  dontGetIt: "I don't get this",
  testShare: (tests: number, lessons: number) =>
    `${tests} of the ${lessons} lessons end with a short test.`,
} as const;

export const CHAPTER_COPY = [
  {
    label: "Plain English",
    caption: "Every idea is explained in everyday words, one small step at a time.",
  },
  {
    label: "See it move",
    caption: "Drag the sliders and watch the numbers change. A calculator does the arithmetic.",
  },
  {
    label: "Simpler when you need it",
    caption: "Stuck? Tap “I don't get this” and the tutor explains it again, more simply.",
  },
  {
    label: "Short checks",
    caption: "A quick question makes sure it clicked before you move on.",
  },
] as const;

export const WHO_FOR = {
  heading: "Who it's for",
  intro: "You don't need a finance or math background. If you can read a news article, you can do this.",
  items: [
    { title: "Total beginners", body: "Start from zero. Every idea is explained before it's used." },
    { title: "Career switchers", body: "Learn how companies, investors and finance teams think." },
    { title: "Small-business owners", body: "Read your own numbers and plan where the money goes." },
    { title: "Investors", body: "Understand what you own and what a fair price looks like." },
  ],
} as const;

export const COURSE = {
  heading: "What you'll learn",
  intro: (classes: number, lessons: number) =>
    `${classes} classes, taken in order. ${lessons} lessons in all, each one short.`,
  showLessons: "Show the lessons",
  counts: (lessons: number, tests: number) => {
    const lessonText = `${lessons} ${lessons === 1 ? "lesson" : "lessons"}`;
    if (tests === 0) return lessonText;
    return `${lessonText} · ${tests} short ${tests === 1 ? "test" : "tests"}`;
  },
} as const;

/** One plain line per class, written from each class's content. Keyed by class id. */
export const CLASS_BLURBS: Readonly<Record<string, string>> = {
  "track.1_accounting":
    "How to read a company's income statement, balance sheet and cash flow statement, and what the numbers really say.",
  "track.2_statistics":
    "How to describe data, spot relationships and think clearly about chance and risk.",
  "track.3_foundations":
    "The core ideas: why money today is worth more than money later, and how risk, bonds, shares and interest rates fit together.",
  "track.4_corporate_finance":
    "How a business decides what to invest in, how to pay for it, and how much cash to hand back to its owners.",
  "track.5_valuation":
    "How to put a value on a business, from its future cash and by comparing it with similar companies.",
  "track.6_investment_philosophies":
    "The main ways people invest, such as value, growth, index funds and market timing, and what the evidence says about each.",
  "track.7_corporate_life_cycle":
    "How companies change from start-up to growth, maturity and decline, and what that means for running and valuing them.",
};

/** One competency per class, true to what the class teaches. Keyed by class id. */
export const OUTCOMES: Readonly<Record<string, string>> = {
  "track.1_accounting": "Read a company's financial statements and tell how it is really doing.",
  "track.2_statistics": "Make sense of data and averages without being fooled by them.",
  "track.3_foundations":
    "Compare money today with money in the future, and weigh risk against reward.",
  "track.4_corporate_finance": "Judge whether a project is worth doing and how it should be paid for.",
  "track.5_valuation":
    "Estimate what a business is worth, and check that number against similar companies.",
  "track.6_investment_philosophies":
    "Choose an investing approach that suits you, and know its strengths and weak spots.",
  "track.7_corporate_life_cycle":
    "Tell where a company is in its life, and what that means for its plans and its value.",
};

export const OUTCOMES_COPY = {
  heading: "What you'll be able to do",
  intro: "One new skill from each class, building on the one before.",
} as const;

export type ComparisonMark = "yes" | "no" | "partly" | "na";

export const COMPARISON = {
  heading: "Why not just ChatGPT, or YouTube and notes?",
  intro: "Both are useful for a quick answer or a single topic. Here is what changes when you want to really learn it.",
  columns: ["General chatbot", "Videos + notes", "Diversified"],
  featureHeader: "What you get",
  marks: { yes: "Yes", no: "No", partly: "Partly", na: "Doesn't apply" },
  rows: [
    { feature: "A complete course, in order", marks: ["no", "partly", "yes"] },
    { feature: "Answers your questions", marks: ["yes", "no", "yes"] },
    { feature: "Sticks to the course, and says when something is outside it", marks: ["no", "na", "yes"] },
    { feature: "Numbers worked out by a calculator", marks: ["partly", "no", "yes"] },
    { feature: "Checks you've got it before moving on", marks: ["no", "no", "yes"] },
    { feature: "Short tests with no help", marks: ["partly", "no", "yes"] },
    { feature: "Picks up exactly where you left off", marks: ["partly", "partly", "yes"] },
  ],
  trustHeading: "What you can count on",
  trust: [
    "Sticks to the course material and says so when a question goes beyond it.",
    "Numbers are worked out by a calculator, not guessed.",
    "During a test the tutor steps away, with no hints.",
  ],
} as const;

export const HOW_IT_WORKS = {
  heading: "How every lesson works",
  intro: "The same calm rhythm in every lesson, so you always know what comes next.",
  steps: [
    { title: "Read", body: "A short part of the lesson, in plain English." },
    { title: "Play with the picture", body: "Move the sliders and see the idea in action." },
    {
      title: "Ask, or tap “I don't get this”",
      body: "Ask the tutor anything about the lesson, or have it explained again more simply.",
    },
    { title: "Quick check", body: "One question to make sure it clicked before you move on." },
    { title: "Short test", body: "Most lessons end with a short test on your own. The tutor steps away, with no hints." },
  ],
} as const;

export const WHY_FINANCE = {
  heading: "Why learn finance at all?",
  intro: "Money decisions are everywhere. Knowing the basics helps you make them with confidence.",
  items: [
    { title: "Your pay", body: "See what a raise or a pension is really worth." },
    { title: "Loans", body: "Know what a loan or a mortgage truly costs you." },
    { title: "Savings", body: "Understand how savings grow over time, and what eats into them." },
    { title: "Investing", body: "Know what you own, and what a fair price looks like." },
    { title: "Running a business", body: "Read your numbers and decide where the money should go." },
    { title: "Reading the news", body: "Follow stories about interest rates, markets and companies." },
  ],
} as const;

export const FAQ_HEADING = "Questions people ask";

export function faqItems(totals: { tracks: number; lessons: number; tests: number }) {
  return [
    {
      question: "What is Diversified, and who is it for?",
      answer: "A step-by-step finance course with a tutor built in. It's for anyone who wants to understand money, business and value, starting from zero.",
    },
    {
      question: "Why not just use ChatGPT or YouTube?",
      answer: "They're great for a quick answer or a single topic. Diversified gives you a complete course in order, a tutor that sticks to the course and says when a question goes beyond it, numbers worked out by a calculator, and checks that you've got it before you move on.",
    },
    {
      question: "What am I paying for?",
      answer: `A complete course: ${totals.lessons} lessons across ${totals.tracks} classes, pictures you can play with, a tutor you can ask at every step, quick checks, ${totals.tests} short tests, and your progress saved so you can pick up exactly where you left off.`,
    },
    {
      question: "How does a lesson work?",
      answer: "You read a short step, play with a picture, ask questions or tap “I don't get this”, and answer a quick check. Most lessons end with a short test on your own.",
    },
    {
      question: "Can I trust the answers?",
      answer: "The tutor sticks to the course material and says so when a question goes beyond it. Numbers are worked out by a calculator, not guessed. During a test the tutor steps away, with no hints. Like any teacher it can still get things wrong, so if something looks off, ask it to explain again.",
    },
    {
      question: "What will I be able to do at the end?",
      answer: "Read a company's financial statements, compare money today with money later, judge whether a project is worth doing, estimate what a business is worth, and choose an investing approach that suits you.",
    },
    {
      question: "How long does it take? Can I go at my own pace?",
      answer: "Go at your own pace. There are no deadlines and no timers. Each step is short, so you can do a little at a time, and the course remembers where you stopped.",
    },
    {
      question: "Do I need a finance or math background?",
      answer: "No. Every idea is explained in plain English before it's used, and a calculator does the arithmetic. If something is unclear, tap “I don't get this”.",
    },
    {
      question: "Where does the material come from?",
      answer: ATTRIBUTION,
    },
    {
      question: "Why learn finance at all?",
      answer: "Because money touches almost every decision: your pay, loans, savings, investing, running a business and reading the news. Knowing the basics helps you decide with confidence.",
    },
  ] as const;
}

export const CLOSING = {
  eyebrow: "Start from zero",
  title: "Ready when you are.",
  titleGradient: "One step at a time.",
  description: "Begin with the first lesson. Stop whenever you like, and pick up exactly where you left off.",
  highlights: [
    "Plain-English lessons",
    "Pictures you can play with",
    "A tutor you can ask",
    "Short tests with no help",
  ],
} as const;

export const FOOTER = {
  label: "Site footer",
  privacy: "Privacy",
  terms: "Terms",
  linksLabel: "On this page",
  links: [
    { label: "What you'll learn", href: "/#course" },
    { label: "How it works", href: "/#how-it-works" },
    { label: "Questions", href: "/#faq" },
  ],
} as const;

export const LOGIN = {
  metaDescription: "Sign in to Diversified to start learning and keep your progress.",
  heading: "Sign in to Diversified",
  welcome: "Welcome. Sign in to start learning and keep your progress as you go.",
  google: "Continue with Google",
  redirecting: "Redirecting to Google…",
  agree: { prefix: "By continuing, you agree to our", join: "and" },
  errors: {
    auth_unconfigured: "Sign-in isn't available right now. Please try again later.",
    oauth_cancelled: "Google sign-in was canceled. Try again whenever you're ready.",
    session_expired: "Sign-in took too long and timed out. Please try again.",
    oauth_failed: "We couldn't open Google sign-in just now. Please try again.",
    auth_failed: "We couldn't finish signing you in. Please try again.",
    network: "We couldn't connect. Check your internet connection and try again.",
  },
} as const;

export const PRIVACY = {
  title: "Privacy",
  metaDescription: "What Diversified keeps when you sign in, and why.",
  sections: [
    {
      title: "What we keep",
      body: "When you sign in with Google, we receive your name and email address so we know it's you. We also keep your progress: the lessons you've finished, your answers to checks and tests, your conversations with the tutor and how you set the pictures.",
    },
    {
      title: "How we use it",
      body: "Only to sign you in, save your progress across devices and keep the service safe. We never sell your personal information.",
    },
    {
      title: "Cookies",
      body: "We use a few essential cookies to keep you signed in and to protect the sign-in step. They are removed when you sign out.",
    },
  ],
} as const;

export const TERMS = {
  title: "Terms of use",
  metaDescription: "The terms for using Diversified's finance lessons.",
  sections: [
    {
      title: "Education only",
      body: "Diversified teaches finance. Nothing here is investment, financial, tax or legal advice, and we never tell you to buy or sell anything.",
    },
    {
      title: "Your account",
      body: "You sign in so we can save your progress. Please keep your account safe, and don't try to disrupt or misuse the service.",
    },
    {
      title: "The lessons and the tutor",
      body: "We work to keep the lessons accurate and the service running. The tutor can make mistakes, so double-check anything important. Lessons and features may change over time.",
    },
    { title: "Where the material comes from", body: ATTRIBUTION },
  ],
} as const;
