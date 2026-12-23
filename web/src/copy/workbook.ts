// Every word on /value/full, the long version for people who already know the words. It uses the proper names, and still
// says what each one is.

import type { StartId } from "@/lib/finance/fcffValuator";
import type { QuestionWords } from "./value";

export const COMPANY_QUESTIONS = {
  name: { short: "Name", ask: "What's the company called?", what: "It goes at the top of the file you save." },
  country: { short: "Country", ask: "Where does it do most of its business?", what: "People want more back in a country where more can go wrong. The numbers for each country are Prof. Damodaran's, from January 2026." },
  industry: { short: "Industry", ask: "What kind of business is it?", what: "This picks the companies we put it next to." },
  region: { short: "Compared with", ask: "Which companies should it sit next to?", what: "The average of its industry everywhere, or only in the US." },

  revenue: { short: "Revenue", ask: "How much did it sell last year?", what: "Everything it sold, before any costs." },
  profit: { short: "Operating profit", ask: "What was its operating profit last year?", what: "What was left of its revenue after the costs of running it, before interest and tax. If it made a loss, go below zero." },
  interest: { short: "Interest paid", ask: "How much interest did it pay last year?", what: "What its loans cost it. This helps us judge how safe its debt is." },
  taxNow: { short: "Tax it pays now", ask: "How much of its profit goes to tax now?", what: "Its real tax bill next to its profit. That's often less than the official rate." },
  taxLater: { short: "Official tax rate", ask: "What's the official tax rate?", what: "The rate on one more dollar of profit. In years 6 to 10 the sums move from what it pays now to this." },
  equity: { short: "Owners' money in its books", ask: "How much of its owners' money is in its books?", what: "What its accounts say belongs to its shareholders.", call: "the book value of equity" },
  debt: { short: "Debt", ask: "How much does it owe?", what: "Everything it has borrowed, long leases included." },
  cash: { short: "Cash", ask: "How much cash does it hold?", what: "Money in the bank, and investments it could sell tomorrow." },
  holdings: { short: "Pieces of other companies", ask: "What are its pieces of other companies worth?", what: "Shares in companies it doesn't run. Their profit isn't in its own, so they're added at the end.", call: "cross holdings" },
  others: { short: "The part others own", ask: "How much of it belongs to somebody else?", what: "Some companies it runs have other owners too. Their part comes off at the end.", call: "minority interests" },
  shares: { short: "Number of shares", ask: "How many shares are there?", what: "Count them in millions." },
  price: { short: "Share price today", ask: "What does one share cost today?", what: "We put it next to the range. It also tells us how the company is split between its owners and its lenders." },

  growthNext: { short: "Revenue growth next year", ask: "How fast does revenue grow next year?", what: "At 5%, every $100 becomes $105." },
  growthLater: { short: "Revenue growth, years 2 to 5", ask: "How fast does it grow in years 2 to 5?", what: "After year 5 it drifts, a little each year, to the pace you set for good." },
  marginNext: { short: "Kept as profit next year", ask: "How much of its revenue does it keep next year?", what: "Operating profit out of every $100 of revenue.", call: "the operating margin" },
  marginLater: { short: "Kept as profit later on", ask: "How much does it keep once it settles?", what: "The operating margin it ends up with, and holds on to." },
  marginYear: { short: "When it gets there", ask: "In which year does it get there?", what: "The margin moves there in equal steps." },
  perDollar: { short: "Revenue for each $1 put in, years 1 to 5", ask: "How much more does it sell for each $1 it puts in?", what: "At 1.7, it has to put in $1 to sell $1.70 more a year. The higher this is, the less its growth costs.", call: "sales to capital" },
  perDollarLater: { short: "Revenue for each $1 put in, years 6 to 10", ask: "And in years 6 to 10?", what: "The same question for the second half." },

  safe: { short: "Safe rate", ask: "What could you earn with no risk at all?", what: "The interest a very safe government pays on a ten-year loan in the same money.", call: "the risk-free rate" },
  how: { short: "What people want back", ask: "How should we find what people want back?", what: "Type it in, or let us work it out from the company's debt, its industry and its country.", call: "the cost of capital" },
  returnNow: { short: "Return a year, years 1 to 5", ask: "What do people want back a year, in years 1 to 5?", what: "Lenders and owners together. After year 5 it drifts to the rate for a settled company." },
  debtHow: { short: "How risky its debt is", ask: "How should we judge its debt?", what: "The safer it looks to lenders, the less interest it pays." },
  kind: { short: "Kind of company", ask: "Is it large and steady, or small and risky?", what: "Lenders ask for more from a small or risky company, even with the same profit." },
  rating: { short: "Credit rating", ask: "What's its credit rating?", what: "A grade for how likely it is to pay its lenders back. Aaa is the best. D means it has already failed to." },
  loanRate: { short: "Interest on a new loan", ask: "What would a new long loan cost it a year?", what: "The interest before tax." },
  loanYears: { short: "Years until its debt is due", ask: "How many years until its debt is due?", what: "The average over all its loans. It turns the debt in its books into what that debt is worth today." },
  swing: { short: "How hard it swings", ask: "How hard does it swing in good and bad years?", what: "Next to an average business, which is 1, and before counting its debt. We use its industry's number unless you have a better one.", call: "the unlevered beta" },

  returnLater: { short: "Return a year, after year 10", ask: "What do people want back after year 10?", what: "By then we treat it as a settled company, and use the safe rate plus 4.23%." },
  growthLast: { short: "Growth after year 10", ask: "After year 10, how fast does it grow for good?", what: "We use the safe rate. Prof. Damodaran never goes above it, because nothing outgrows the whole economy forever." },
  newMoney: { short: "What new investment earns, after year 10", ask: "After year 10, what does new investment earn?", what: "We use what people want back, so growing after year 10 adds no value of its own.", call: "the return on invested capital" },
  taxLast: { short: "Tax after year 10", ask: "Does it go on paying the tax it pays now?", what: "Most companies can't put tax off forever, so we move to the official rate." },
  wait: { short: "Wait before new investment pays off", ask: "How long before new investment brings in revenue?", what: "A shop can open in months. A mine takes years." },
  losses: { short: "Past losses to take off its tax", ask: "Does it have past losses to take off its tax?", what: "It pays no tax until its profits have made up for them.", call: "a loss carryforward" },
  fail: { short: "Chance it fails", ask: "How likely is it to fail?", what: "For a big, steady company put 0." },
  failWorth: { short: "What it would sell for then", ask: "If it fails, what would its parts sell for?", what: "Say it as a share of what's in its books, or of what we worked out." },
  failShare: { short: "How much of that", ask: "How much of that would come back?", what: "At 50%, half of it." },
  staff: { short: "Shares promised to its staff", ask: "Has it promised shares to its staff?", what: "Many companies let their people buy shares later, at a price set now. That's worth something, and it comes out of what the other owners get.", call: "employee stock options" },
} as const satisfies Readonly<Record<string, QuestionWords>>;

export type CompanyQuestionId = keyof typeof COMPANY_QUESTIONS;
export type GroupId = "today" | "future" | "returns" | "rare";

const plural = (n: number): string => (n === 1 ? "1 year" : `${n} years`);

export const WORKBOOK = {
  title: "The full version",
  metaDescription: "Value a company over ten years, with real companies next to your guesses and the settings from Prof. Damodaran's own spreadsheet.",
  level: "Advanced",
  intro: "This is for people who already know the words. It looks ten years ahead, puts your guesses next to thousands of real companies, and has the settings from Prof. Damodaran's own spreadsheet.",
  short: "New to this? Start with the clinic",

  start: "Start from",
  starts: {
    almarai: "Almarai, the example in his spreadsheet",
    "cloud-saas": "A fast-growing software company, made up",
    "consumer-staples": "A steady household brand, made up",
    custom: "A company of your own",
  } satisfies Readonly<Record<StartId, string>>,
  putBack: "Put the starting numbers back",

  range: "The range",
  numbers: "The numbers behind it",
  groups: {
    today: { title: "The company today", text: "From its last yearly report. Amounts are in millions." },
    future: { title: "Your guesses about its future", text: "How fast it grows, how much it keeps, and what that growth costs." },
    returns: { title: "What people want back", text: "The riskier it looks, the more they want." },
    rare: { title: "Settings most people leave alone", text: "Each one starts where Prof. Damodaran's spreadsheet starts." },
  } satisfies Readonly<Record<GroupId, { title: string; text: string }>>,
  average: "Use its industry's averages",

  everywhere: "Companies everywhere",
  onlyUs: "US companies",
  typed: "I'll type it in",
  worked: "Work it out",
  workedOut: (rate: string) => `${rate}, worked out`,
  byInterest: "By the interest it pays",
  byRating: "By its credit rating",
  byRate: "I know what a new loan costs it",
  large: "Large and steady",
  small: "Small or risky",
  ownNumber: "Use my own number",
  industrys: (n: string) => `${n}, its industry's`,
  usual: (rate: string) => `${rate}, as usual`,
  keepsRate: "Yes, it keeps paying what it pays now",
  asNow: "What it pays now",
  official: "The official rate",
  waits: ["No wait", "1 year", "2 years", "3 years"],
  hasLosses: "Yes, it has some",
  noLosses: "None",
  ofBooks: "A share of what's in its books",
  ofWorth: "A share of what we worked out",
  hasStaff: "Yes, it has",
  noStaff: "None",
  staffBlanks: { count: "How many, in millions", strike: "The price they'll pay", years: "Years they have left", swing: "How much the share price moves in a year" },
  staffSaid: (count: string) => `${count} million`,
  year: (n: number) => `Year ${n}`,
  years: plural,
  million: "million",

  builtFrom: (owners: string, lenders: string, share: string) => `Its owners want ${owners} a year. Its lenders cost it ${lenders} after tax, and they put up ${share} of the money.`,
  why: "The low end is where people want 0.75 points more back and it keeps $2 less out of every $100. The high end is the other way round.",
  priceApart: "When the price is outside the range, that doesn't have to mean the price is wrong. The people paying it may know something these guesses don't.",
  noAnswer: "It can't grow faster forever than people want back. Lower the growth after year 10, or raise the return, and there will be an answer.",

  behind: "What it's made of",
  save: "Save all the numbers",
  saveText: "It opens in any spreadsheet.",
} as const;

/** Titles, labels and sentences of the pictures. `**` marks the part that matters. */
export const WORKBOOK_PICTURES = {
  range: (currency: string | null) => `What one share might be worth${currency ? `, in ${currency}` : ""}`,
  low: "If you're too hopeful",
  middle: "On your guesses",
  high: "If you're too careful",
  price: "Price today",
  between: (low: string, high: string) => `Somewhere between **${low} and ${high}** a share, on these guesses.`,
  about: (amount: string) => `About **${amount}** a share, on these guesses.`,
  upTo: (high: string) => `Somewhere between nothing and **${high}** a share, on these guesses.`,
  nothing: "On these guesses it owes more than it's worth, so **nothing is left for a share**.",
  sells: (price: string) => ` Today it sells for ${price}.`,

  inMillions: (title: string, currency: string) => `${title}, in millions of ${currency}`,
  split: "From the whole company to its shareholders",
  whole: "The business",
  debt: "Debt",
  others: "Others' part",
  cash: "Cash",
  holdings: "Pieces of others",
  staff: "Staff shares",
  shareholders: "Shareholders",
  splitSaid: (whole: string, left: string) => `The business is worth about ${whole}. Take off what isn't theirs, add what it holds, and about **${left} is left for its shareholders**.`,
  splitShort: (whole: string) => `The business is worth about ${whole}, and it owes more than that. **Nothing is left for its shareholders.**`,

  ten: "Cash left over in the next ten years",
  year: "Year",
  from: (first: string, last: string) => `It goes from ${first} in year 1 to **${last} in year 10**.`,
  far: (cents: number) => ` About ${cents} cents of every dollar of value comes from the years after that.`,
} as const;

export const COMPARED = {
  title: "Next to real companies",
  text: (firms: string, industry: string) => `${firms} of them, in ${industry}. The numbers are Prof. Damodaran's, from January 2026.`,
  names: { revGrowth: "Revenue growth, years 2 to 5", operatingMargin: "Kept as profit later on", salesToCapital: "Revenue for each $1 put in", wacc: "What people want back" },
  yours: "Yours",
  half: (low: string, high: string) => `Half of them are between ${low} and ${high}.`,
  below: "Yours is lower than three out of four.",
  inside: "Yours is in that middle half.",
  above: "Yours is higher than three out of four.",

  checks: "Four more checks",
  back: { label: "Put back into the business", text: "Of what it earns after tax, over ten years" },
  earns: { label: "What new investment earns", text: "A year, over ten years" },
  earnsNow: { label: "What the money in it earns now", text: "A year, after tax" },
  wanted: { label: "What people want back", text: "A year, on average over ten years" },
  none: "Nothing put in",
} as const;

export const TWO_AT_ONCE = {
  title: "What if you're wrong about two things?",
  text: (currency: string) => `What one share might be worth, in ${currency}. Your guesses are in the middle.`,
  pick: "Which two",
  pairs: { wacc_margin: "Return and profit", growth_margin: "Growth and profit" },
  rows: { wacc_margin: "Return wanted", growth_margin: "Growth" },
  columns: "Kept as profit later on",
  none: "No answer",
} as const;

export const TEN_YEARS = {
  title: "See all ten years",
  caption: "Year by year, in millions",
  year: "Year",
  after: "After that",
  columns: {
    revenueGrowth: "Growth",
    revenues: "Revenue",
    operatingMargin: "Kept as profit",
    ebit: "Operating profit",
    taxRate: "Tax rate",
    ebitAfterTax: "Profit after tax",
    reinvestment: "Put back in",
    fcff: "Cash left over",
    costOfCapital: "Return wanted",
    pvFcff: "Worth today",
    investedCapital: "Money in the business",
    roic: "What that money earns",
  },
} as const;

/** The saved file. */
export const SAVED = {
  company: "Company", country: "Country", industry: "Industry", currency: "Currency", scale: "Amounts in", millions: "millions",
  low: "A share, low end", middle: "A share, on these guesses", high: "A share, high end", price: "Share price today",
  tenYears: "Ten years of cash, worth today", later: "Every year after that, worth today", whole: "The business",
  debt: "Debt", others: "The part others own", cash: "Cash", holdings: "Pieces of other companies", staff: "Shares promised to its staff",
  shareholders: "Left for its shareholders", shares: "Number of shares, in millions", none: "No answer",
} as const;

/** Where to find each thing in the spreadsheet this follows. */
export const SPREADSHEET = {
  title: "Find it in Prof. Damodaran's spreadsheet",
  text: "This page follows it line by line, and gives the same answer for Almarai. The four steps for the clinic are a shorter version of the same sums.",
  what: "What",
  where: "Where",
  places: [
    ["Revenue and operating profit", "Input sheet, B11 and B12"],
    ["Debt, cash and tax", "Input sheet, B15, B18, B23 and B24"],
    ["Growth and profit guesses", "Input sheet, B26 to B29"],
    ["Revenue for each $1 put in", "Input sheet, B31 and B32"],
    ["Safe rate and return wanted", "Input sheet, B34 and B35"],
    ["Growth after year 10", "Input sheet, B68"],
    ["How hard it swings, and the extra for owning a business", "Cost of capital worksheet, B22, B26 and B27"],
    ["What its debt costs", "Cost of capital worksheet, B33 to B38, and Synthetic rating"],
    ["Its split between owners and lenders", "Cost of capital worksheet, rows 60 to 62"],
    ["Ten years of revenue, profit and tax", "Valuation output, rows 2 to 7"],
    ["Money put back in, and cash left over", "Valuation output, rows 8 and 9"],
    ["What all that cash is worth today", "Valuation output, rows 12 to 21"],
    ["From the business to its shareholders", "Valuation output, rows 24 to 29"],
  ],
  sheet: { label: "Get his spreadsheet", href: "https://pages.stern.nyu.edu/~adamodar/pc/fcffsimpleginzu.xlsx" },
  notes: { label: "Read his notes on valuing with cash", href: "https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/dcfval.pdf" },
} as const;
