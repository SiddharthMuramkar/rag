// Restored Liquid Glass copy for the public pages: landing (/), curriculum,
// how-it-works, sign-in, privacy, and terms.
// Plain English only — every string value must pass findJargon(text, CHROME_TIERS) === [].

export const START_HREF = "/login?returnTo=%2Flearn";
export const SAMPLE_ANCHOR = "#try-a-lesson";
export const COURSE_ANCHOR = "#course";

export const DISCLAIMER = "Financial education only — not investment advice.";
export const ATTRIBUTION =
  "Based on Prof. Aswath Damodaran's publicly available NYU Stern classes. Not affiliated with or endorsed by Prof. Damodaran or NYU.";

export const SITE_DESCRIPTION =
  "Learn finance from zero, step by step: 7 interactive courses, 163 lessons of 3 steps, 489 interactive pictures across 16 kinds, and 163 short tests (815 questions, 271 of them Prof. Damodaran's own) based on Prof. Aswath Damodaran's public finance curriculum.";

export const HERO = {
  eyebrow: "Prof. Damodaran's Curriculum · Made Interactive",
  title: "Understand money, business, and value.",
  titleLines: ["Understand money,", "business, and value."] as const,
  lead: "A guided finance course for people starting from zero — no math background needed. Start by reading real financial statements, change the numbers to see how they work, and build up to valuing a business.",
  primaryCta: "Start learning",
  continueCta: "Continue learning",
  secondaryCta: "Try a lesson",
  browseCta: (lessons: number) => `Browse all ${lessons} lessons`,
  scopeParts: (totals: { tracks: number; lessons: number; tests: number }) =>
    [
      `${totals.tracks} courses`,
      `${totals.lessons} lessons of 3 steps`,
      `${totals.tests} short tests`,
    ] as const,
  scope: (totals: { tracks: number; lessons: number; tests: number }) =>
    `${totals.tracks} courses · ${totals.lessons} lessons · ${totals.tests} short tests`,
  fullScope:
    "7 courses · 163 lessons of 3 steps · 489 pictures of 16 kinds · 163 short tests (815 questions, 271 of them Prof. Damodaran's own)",
} as const;

export const TRY_LESSON = {
  heading: "Try a real lesson step",
  intro:
    "Make a prediction, move the numbers yourself, and see how a lesson feels — no sign\u2011in needed.",
} as const;

export const HOW_IT_WORKS = {
  heading: "How lessons work",
  intro: "One calm rhythm across 3 clear steps and a 5-question short test, so you always know what comes next.",
  steps: [
    {
      title: "Read & predict",
      body: "Start with a short plain-English explanation and predict what should happen before seeing the answer.",
    },
    {
      title: "Move the numbers",
      body: "Every step includes an interactive picture (489 pictures across 16 kinds) so you can change inputs and see how cash flows, risk, or value respond.",
    },
    {
      title: "Ask in plain English",
      body: "In a real lesson, ask the tutor anything, tap “I don't understand” for a simpler take, and answer a quick check.",
    },
    {
      title: "Take the short test",
      body: "Every lesson ends with a 5-question short test on your own, with your progress saved right where you stopped.",
    },
  ],
  trustHeading: "What you can count on",
  trust: [
    "Sticks to the course material, and says so when a question goes beyond it.",
    "Numbers are worked out by a calculator, not guessed.",
    "During a short test, the tutor steps away with no hints.",
  ],
} as const;

export const COURSE = {
  heading: "7 courses, in order",
  intro: (_classes: number, lessons: number) => {
    void _classes;
    return `${lessons} lessons of 3 steps building from reading financial statements to valuing a business.`;
  },
  showLessons: "Show the lessons",
  startHere: "Start here",
  exploreAll: (lessons: number) => `Explore all ${lessons} lessons`,
  viewClass: (lessons: number) => `See ${lessons} ${lessons === 1 ? "lesson" : "lessons"}`,
  counts: (lessons: number, tests: number) => {
    const lessonText = `${lessons} ${lessons === 1 ? "lesson" : "lessons"}`;
    if (tests === 0) return lessonText;
    return `${lessonText} · ${tests} short ${tests === 1 ? "test" : "tests"}`;
  },
} as const;

/** One plain line per course, written from each course's content. Keyed by track id. */
export const CLASS_BLURBS: Readonly<Record<string, string>> = {
  "track.1_accounting":
    "How to read a company's income statement, balance sheet, and cash flow statement, and what the numbers really say.",
  "track.2_statistics":
    "How to describe data, spot relationships, and think clearly about chance and risk.",
  "track.3_foundations":
    "The core ideas: why money today is worth more than money later, and how risk, bonds, shares, and interest rates fit together.",
  "track.4_corporate_finance":
    "How a business decides what to invest in, how to pay for it, and how much cash to hand back to its owners.",
  "track.5_valuation":
    "How to put a value on a business, from its future cash and by comparing it with similar companies.",
  "track.6_investment_philosophies":
    "The main ways people invest, such as value, growth, index funds, and market timing, and what the evidence says about each.",
  "track.7_corporate_life_cycle":
    "How companies change from start-up to growth, maturity, and decline, and what that means for running and valuing them.",
};

/** One competency per course, true to what the course teaches. Keyed by track id. */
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

export const FAQ_HEADING = "Common questions";
export const FAQ_INTRO =
  "Plain answers about how the lessons work, how access works right now, and where the material comes from.";

export function faqItems(totals: { tracks: number; lessons: number; tests: number }) {
  const questionCount = totals.tests * 5;
  return [
    {
      question: "Do I need a finance or math background?",
      answer:
        "No. The course starts from zero with reading a company's financial statements. Every idea is explained in everyday English before it is used, and a built-in calculator handles the arithmetic.",
    },
    {
      question: "What does a real lesson feel like?",
      answer:
        "Each lesson has 3 short, plain-English steps with an interactive picture so you can make a prediction and see what changes when you move the numbers. You can ask the tutor questions or tap “I don't understand” for a simpler explanation.",
    },
    {
      question: "How do I get access right now?",
      answer:
        "Online checkout is not open yet. Signing in with Google lets you open the guided course preview and save your progress in your account, with no payment asked today.",
    },
    {
      question: "How do the short tests work?",
      answer: `Every one of the ${totals.lessons} lessons across all ${totals.tracks} courses ends with a 5-question short test on your own (${totals.tests} short tests and ${questionCount} questions in total, including 271 of Prof. Damodaran's own). During a short test the tutor steps away with no hints, your answers are checked automatically, and you can review and retake any test.`,
    },
    {
      question: "How long does it take, and can I go at my own pace?",
      answer:
        "Go at your own pace with no deadlines or pressure. Each lesson has 3 short steps, so you can study a little at a time and pick up right where you stopped.",
    },
    {
      question: "Are the lessons based on real company examples?",
      answer:
        "Yes. Throughout the courses, concepts are worked through using real company financial statements, filings, and market figures so you practice reading the same numbers businesses report.",
    },
    {
      question: "Where does the course material come from?",
      answer: ATTRIBUTION,
    },
    {
      question: "Can I trust the tutor, and is this financial advice?",
      answer:
        "The tutor sticks to the course material, says when a question goes beyond it, and uses a calculator for arithmetic — though like any teacher it can still make mistakes, so double-check important numbers. Everything in Diversified is for educational study only, never personal financial, investment, tax, or legal advice.",
    },
  ] as const;
}

export const CLOSING = {
  eyebrow: "Start from zero",
  title: "Ready to open the first lesson?",
  description:
    "Begin with reading real financial statements, stop whenever you like, and pick up right where you left off.",
} as const;

export const FOOTER = {
  label: "Site footer",
  privacy: "Privacy",
  terms: "Terms",
  linksLabel: "Site links",
  links: [
    { label: "Home", href: "/" },
    { label: "Curriculum", href: "/curriculum" },
    { label: "How it works", href: "/how-it-works" },
    { label: "Start learning", href: "/learn" },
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
  metaDescription:
    "What Diversified stores when you browse or sign in, which service providers handle your data, and what we never collect.",
  sections: [
    {
      title: "Browsing without signing in",
      body: "You can read the public home page, browse the curriculum explorer, see how lessons work, and try the interactive previews without an account. Guest exploration runs locally in your browser and sends no personal details, progress records, or tutoring requests to our servers.",
    },
    {
      title: "Account and study records",
      body: "When you sign in with Google through our dedicated authentication provider, we receive your name, email address, and account identifier so we can recognize you across visits. We store your signed-in study records in Neon Postgres: completed lessons, check-in responses, tutor conversations, interactive settings, and short-test history.",
    },
    {
      title: "Tutoring, course search, and service diagnostics",
      body: "When you ask a question or tap “I don't understand” inside a signed-in lesson, your question and current lesson context are sent to AI language-model providers to write a plain-English reply, and your question is sent to our course search service to find matching notes. Short tests are graded automatically without sending your answers to the tutor. We also record technical service diagnostics so we can spot and fix outages or errors.",
    },
    {
      title: "Cookies and browser storage",
      body: "We use essential authentication cookies solely to keep you signed in and protect the sign-in flow; signing out clears them. We also use your browser's storage on your device for your light or dark theme preference, your lesson progress cache, in-progress drafts, and local Valuation Workbench drafts.",
    },
    {
      title: "No advertising trackers or third-party analytics",
      body: "Diversified loads no third-party advertising trackers and no third-party analytics scripts. We never sell your personal information.",
    },
  ],
} as const;

export const TERMS = {
  title: "Terms of use",
  metaDescription:
    "Plain-English educational-use terms for Diversified's guided finance course.",
  sections: [
    {
      title: "Educational study only",
      body: "Diversified is a guided finance course for educational study only. Nothing in the lessons, interactive visuals, tutor replies, or short tests is personal financial, investment, tax, or legal advice, and Diversified never recommends buying, holding, or selling any security.",
    },
    {
      title: "Illustrative company examples",
      body: "Examples that reference real companies, public financial filings, or historical market figures are included strictly to teach financial concepts. They are illustrative snapshots rather than current market data or company recommendations.",
    },
    {
      title: "Access and accounts today",
      body: "Online checkout is not open yet, and no payment is requested today. Signing in creates an account so Diversified can open the guided course preview and save your study progress. Please keep your account secure and do not disrupt or misuse the service.",
    },
    {
      title: "Lessons, tutor replies, and availability",
      body: "We work to keep the lessons, calculations, and service accurate and available, though features and lessons may change over time. Tutor replies can occasionally contain mistakes, so always verify important calculations independently.",
    },
    {
      title: "Curriculum attribution",
      body: ATTRIBUTION,
    },
  ],
} as const;
