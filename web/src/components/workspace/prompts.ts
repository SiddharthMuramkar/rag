export type StarterPrompt = {
  id: string;
  topic: string;
  title: string;
  prompt: string;
};

// Each prompt is a question the course material can plausibly answer.
export const STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    id: "accounting-identity",
    topic: "Accounting 101",
    title: "Accounting identity tables",
    prompt:
      "Show the accounting identity as a table: how do assets, liabilities and equity have to balance on a balance sheet?",
  },
  {
    id: "wacc-dcf",
    topic: "Valuation",
    title: "WACC and DCF calculators",
    prompt:
      "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
  },
  {
    id: "corporate-life-cycle",
    topic: "Corporate Life Cycle",
    title: "Corporate life cycle",
    prompt:
      "How do a firm's financing and dividend choices change as it moves through the corporate life cycle?",
  },
  {
    id: "ratings-spreads",
    topic: "Ratings and spreads",
    title: "Ratings and spread slides",
    prompt:
      "Which slides show the ratings and default spread table, and how does a firm's rating set its default spread?",
  },
  {
    id: "post-class-quizzes",
    topic: "Post-class quizzes",
    title: "Post-class quiz",
    prompt:
      "Quiz me on the cost of capital material from the post-class quizzes, one question at a time.",
  },
  {
    id: "investment-philosophies",
    topic: "Investment philosophies",
    title: "Investment philosophies",
    prompt:
      "How do the investment philosophies in the course differ in how they choose which stocks to buy?",
  },
];
