export type StarterPrompt = {
  id: string;
  topic: string;
  title: string;
  prompt: string;
};

// Each prompt is a question Prof. Damodaran's course material answers clearly.
export const STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    id: "accounting-identity",
    topic: "Accounting",
    title: "The accounting identity",
    prompt:
      "Show the accounting identity as a table: how do assets, liabilities and equity have to balance on a balance sheet?",
  },
  {
    id: "wacc-dcf",
    topic: "Valuation",
    title: "Cost of capital & DCF",
    prompt:
      "How do I compute the cost of capital (WACC) for a firm and then use it to discount free cash flows in a DCF valuation?",
  },
  {
    id: "corporate-life-cycle",
    topic: "The Corporate Life Cycle",
    title: "Financing across a company's life",
    prompt:
      "How do a firm's financing and dividend choices change as it moves through the corporate life cycle?",
  },
  {
    id: "ratings-spreads",
    topic: "Corporate Finance",
    title: "Credit ratings & default spreads",
    prompt:
      "Which slides show the ratings and default spread table, and how does a firm's rating set its default spread?",
  },
  {
    id: "post-class-quizzes",
    topic: "Practice Check",
    title: "Cost of capital practice check",
    prompt:
      "Quiz me on the cost of capital material from the post-class quizzes, one question at a time.",
  },
  {
    id: "investment-philosophies",
    topic: "Investment Philosophies",
    title: "Comparing investing styles",
    prompt:
      "How do the investment philosophies in the course differ in how they choose which stocks to buy?",
  },
];
