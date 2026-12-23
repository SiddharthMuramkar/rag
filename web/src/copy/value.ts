// Every word on /value. Amounts arrive already written out, in the business's own currency.

import type { ValuationProblem } from "@/lib/finance/guidedValuation";

/** What each question says. `clinic` is the example, and `call` is the name an accountant would use. TIPS below take the
 * example's place where we know something about their own country. */
export interface QuestionWords {
  /** In the list of numbers, once answered. */
  short: string;
  ask: string;
  what: string;
  call?: string;
  clinic?: string;
}

export const QUESTIONS_COPY = {
  place: { short: "Country", ask: "Which country is it in?", what: "This sets the money it uses, the usual tax rate, and how careful people are there. You can change any of them later." },
  currency: { short: "Money it uses", ask: "Which money does it use?", what: "Every amount on this page is in this one." },
  sales: {
    short: "Sales in a year",
    ask: "How much does it sell in a year?",
    what: "Everything it charges its customers in a normal year, even if some of them pay later.",
    call: "revenue",
    clinic: "The clinic sells $600,000 of care a year.",
  },
  costs: {
    short: "Running costs",
    ask: "What does it cost to run for a year?",
    what: "Pay, rent, supplies, power. Leave out tax, loans and new equipment, because they come later. If you own it and don't pay yourself, add what you'd have to pay someone else.",
    call: "operating costs",
    clinic: "The clinic costs $428,000 a year to run.",
  },
  wear: {
    short: "Wear and tear",
    ask: "How much does its equipment wear out in a year?",
    what: "A $60,000 van that lasts five years wears out by $12,000 a year. No cash leaves, but it lowers the profit you pay tax on.",
    call: "depreciation",
    clinic: "The clinic's equipment wears out by $12,000 a year.",
  },
  tax: {
    short: "Tax on profit",
    ask: "How much of its profit goes to tax?",
    what: "The share of every $100 of profit that goes to the government. If you're not sure, leave it as it is.",
    clinic: "The clinic pays 25%, so $25 of every $100.",
  },
  equipment: {
    short: "New equipment",
    ask: "What does it spend on new equipment in a year?",
    what: "Machines, furniture, vehicles, computers. Think of a normal year.",
    call: "capital spending",
    clinic: "The clinic spends $32,000 a year.",
  },
  tied: {
    short: "Extra money tied up",
    ask: "How much more of its money is tied up than a year ago?",
    what: "A business that grows waits on more unpaid bills and keeps more on its shelves. Nobody can take that money out. If you're not sure, put 0.",
    call: "working capital",
    clinic: "At the clinic it's $10,000, mostly bills patients haven't paid yet.",
  },
  oneTime: {
    short: "One-time cost",
    ask: "Did it pay for something big that won't happen again?",
    what: "Leave it out of the running costs, so one bad year doesn't count against every year to come.",
    clinic: "The clinic paid $15,000 for a repair.",
  },
  growth: {
    short: "Sales growth",
    ask: "How much more will it sell each year?",
    what: "At 5%, every $100 of sales becomes $105. If you think sales will fall, go below zero.",
    clinic: "The clinic expects 5%, then a little less.",
  },
  margin: {
    short: "Kept before tax",
    ask: "How much of its sales will be left before tax?",
    what: "After running costs and wear and tear. If $27 is left from every $100 of sales, that's 27%.",
    call: "the profit margin",
    clinic: "The clinic expects to keep as much of each sale as it does now.",
  },
  laterWear: { short: "Wear and tear", ask: "How much will equipment wear out in years 2 and 3?", what: "It usually creeps up as a business buys more." },
  laterEquipment: { short: "New equipment", ask: "What will it spend on equipment in years 2 and 3?", what: "To sell more, most businesses have to buy more." },
  laterTied: { short: "Extra money tied up", ask: "How much more will be tied up in years 2 and 3?", what: "More sales mean more bills waiting to be paid." },
  owes: {
    short: "What it owes",
    ask: "How much does it still owe?",
    what: "Every loan it hasn't paid back, to a bank or anyone else. Lenders get paid before owners do, so they settle for less.",
    clinic: "The clinic owes $200,000.",
  },
  interest: {
    short: "Interest on a loan",
    ask: "What would a new long loan cost it a year?",
    what: "The interest a bank would ask for today. An old loan may be cheaper, but it runs out.",
    call: "the cost of debt",
    clinic: "The clinic would pay 6%.",
  },
  swing: {
    short: "How hard it swings",
    ask: "How hard does it swing in good and bad years?",
    what: "Next to an average business, which is 1. In a bad year people still buy milk, and a boat can wait.",
    call: "beta",
    clinic: "The clinic is 1.6. It's small and it owes money, so a bad year hits its owner hard.",
  },
  safe: {
    short: "Safe rate",
    ask: "What could you earn with no risk at all?",
    what: "The interest a very safe government pays on a ten-year loan in the same money.",
    call: "the risk-free rate",
    clinic: "For the clinic we use 4%, as the lessons do.",
  },
  extra: {
    short: "Extra for owning a business",
    ask: "How much more do people want for owning a business?",
    what: "On top of the safe rate, for a business that swings as much as the average one.",
    call: "the equity risk premium",
    clinic: "For the clinic we use 5%.",
  },
  country: {
    short: "Extra for the country",
    ask: "Does it work somewhere more can go wrong?",
    what: "Weak courts, prices that jump, a government that might not pay its bills. For a steady country, put 0.",
    call: "the country risk premium",
    clinic: "The clinic is somewhere steady, so it's 0%. For India, Prof. Damodaran added 2.85% in January 2026.",
  },
  forever: {
    short: "Growth after year 3",
    ask: "After year 3, how fast does it grow for good?",
    what: "Nothing outgrows the whole economy forever. So Prof. Damodaran never goes above the safe rate.",
    clinic: "For the clinic we say 3%. The safe rate is 4%.",
  },
  spare: {
    short: "Spare cash",
    ask: "How much spare cash does it have?",
    what: "Money in the bank that it doesn't need to run. That belongs to the owners too, so it's added on.",
    clinic: "The clinic has $60,000 it doesn't need.",
  },
  range: {
    short: "Range, each way",
    ask: "How far should the range reach?",
    what: "At 1, we try one point more and one point less than people want back.",
  },
} as const satisfies Readonly<Record<string, QuestionWords>>;

export type QuestionId = keyof typeof QUESTIONS_COPY;

/** For a business of their own: what's usual where it is. Countries arrive as they read in a sentence, rates written out. */
export const TIPS = {
  tax: (country: string, rate: string) => `Companies in ${country} pay about ${rate}. A small one may pay less.`,
  growth: (country: string, rate: string) => `Prices in ${country} go up by about ${rate} a year. If it only sells as much as it does now, its sales still grow by that.`,
  margin: "We've filled in what it keeps now.",
  interest: (rate: string) => `If you don't know, leave it at ${rate}. That's the safe rate, plus something for what can go wrong.`,
  forever: (country: string, prices: string, safe: string) => `Prices in ${country} go up by about ${prices} a year, so at ${prices} it keeps up with them and no more. The safe rate there is about ${safe}.`,
  swing: "A small business with one owner usually swings more than a big company.",
  safe: (country: string, rate: string, faster: boolean) => `In America it's 3.95%. Prices in ${country} rise ${faster ? "faster" : "more slowly"}, so there it's about ${rate}.`,
  extra: "In January 2026 Prof. Damodaran used 4.23%.",
  country: (country: string, rate: string) => `In January 2026 Prof. Damodaran added ${rate} for ${country}.`,
} as const;

export const VALUE = {
  title: "Value a business yourself",
  metaDescription: "Work out what a small business might be worth in four steps, with a clinic that's filled in for you or a business of your own.",
  who: "Which business?",
  clinic: "The clinic",
  mine: "Your own business",
  steps: "The four steps",
  step: (n: number) => `Step ${n} of 4`,
  goTo: (n: number, title: string) => `Go to step ${n}: ${title}`,

  titles: ["How much cash does it make?", "What happens after that?", "How sure is that cash?", "So what is it worth?"],
  text: [
    {
      clinic: "Someone offers to buy your clinic. What they'd get is the cash it can hand over, year after year. So start with one ordinary year, and see what's left after the bills, the tax and the new equipment.",
      mine: "A buyer pays for the cash a business can hand over, year after year. So start with one ordinary year, and see what's left after the bills, the tax and the new equipment. Round numbers are fine.",
    },
    "Nobody knows the future. So you make a careful guess, write it down, and see where it leads. Two things matter most: how much it sells, and how much of that it keeps.",
    "Cash you might not get is worth less than cash you're sure of. So how much would people want back each year for putting their money in? The bank settles for less, because it gets paid first.",
  ],
  /** Step 4 explains itself with the return they arrived at in step 3. */
  worthText: (rate: string, nextYear: string, today: string) =>
    `If people want ${rate} a year, then ${nextYear} next year is worth ${today} to them today. Shrink every year's cash like that, the far ones most, add it all up, and you have a value. Nobody can be sure about the ${rate}, so try a little more and a little less.`,
  /** Step 3, for a business of their own somewhere people are more careful. */
  inCountry: (country: string, extra: string) => `In ${country} they want about ${extra} more than in the steadiest countries, because more can go wrong there.`,
  lesson: "The lesson behind this step:",

  numbers: { clinic: "The numbers behind it", mine: "Your numbers" },
  numbersText: "Change any of them and watch the picture.",
  finer: ["Was there anything unusual this year?", "Equipment and tied-up money in years 2 and 3", "The safe rate, and what's added to it", "How wide the range is"],
  finerOwn: "Which money it uses, and anything unusual this year",
  choose: "Choose a country",
  chooseOne: "Pick its country first. If it isn't there, take “Somewhere else” at the end.",
  elsewhere: "Somewhere else",
  question: (n: number, of: number) => `Question ${n} of ${of}`,
  year: (n: number) => `Year ${n}`,
  then: (first: string, second: string) => `${first}, then ${second}`,
  again: "It will happen every year",
  leftOut: (amount: string) => `${amount}, left out`,
  everyYear: (amount: string) => `${amount}, every year`,
  called: (name: string) => `You may hear it called ${name}.`,
  swings: [
    { label: "Steadier", value: 0.7 },
    { label: "Average", value: 1 },
    { label: "Swings more", value: 1.6 },
  ],
  less: "Less",
  more: "More",
  needsSales: "It needs some sales before it can be worth something.",
  notNumber: "We can't read that. Use digits, like 5 or 5,000.",
  tooLow: (least: string) => `This can't be below ${least}.`,
  tooHigh: (most: string) => `This can't be above ${most}.`,
  next: "Next",
  done: "Done",
  onward: "Continue",
  back: "Back",
  empty: "Your picture appears here as you answer.",

  keptHere: "What you type stays on this device.",
  clear: "Clear these numbers",
  putBack: "Put the clinic's numbers back",
  tryMine: "Try your own business",
  save: "Save this as a file",
  fileName: "what-it-might-be-worth.txt",
  practice: "This is for learning. Before you buy or sell a real business, talk to someone who does it for a living.",

  fullTitle: "Want to go further?",
  fullText: "The full version looks ten years ahead and sets your guesses beside thousands of real companies. It's made for people who already speak the language.",
  fullLink: "Open the full version",

  problems: {
    sales: "It has no sales yet, so there's nothing to value.",
    belowZero: "What it owes and its spare cash can't be below zero.",
    tax: "Tax has to be between 0% and 100%.",
    shrink: "Sales can't fall by more than all of them.",
    range: "The range has to reach a little way in each direction.",
    growth: "It can't grow faster forever than people want back. Lower the growth after year 3 and there will be an answer.",
    tooBig: "Those numbers are too big to work with. Is there a zero too many?",
  } satisfies Readonly<Record<ValuationProblem, string>>,
} as const;

/** Titles, labels and the sentence under each picture. `**` marks the part that matters. */
export const PICTURES = {
  cash: "Where a year of sales goes",
  sales: "Sales",
  costs: "Running costs",
  oneTime: "One-time cost",
  tax: "Tax",
  equipment: "New equipment",
  tied: "Tied up",
  left: "Left over",
  cashLeft: (sales: string, left: string) => `Out of ${sales} in sales, **${left} is left** at the end of the year.`,
  cashSoFar: (sales: string, left: string) => `Out of ${sales} in sales, **${left} is left** so far.`,
  cashShort: (short: string) => `At the end of the year it's **${short} short**. Somebody has to put that in.`,

  years: "Cash left over, year by year",
  year: "Year",
  yearsUp: (first: string, last: string) => `On these guesses, the cash left over grows from ${first} to **${last} in year 3**.`,
  yearsDown: (first: string, last: string) => `On these guesses, the cash left over shrinks from ${first} to **${last} in year 3**.`,
  yearsSame: (each: string) => `On these guesses, it leaves about **${each} every year**.`,
  yearsShort: (short: string) => `On these guesses, it's **${short} short** in year 3.`,

  wanted: "What people want back each year",
  bank: "The bank, after tax",
  owners: "Its owners",
  together: "Both together",
  wantedBoth: (borrowed: string, rate: string) => `About ${borrowed} of what it's worth is owed to the bank, so together they want **${rate} a year**. The riskier it looks, the more they want.`,
  wantedOwners: (rate: string) => `It owes nothing, so it's what the owners want: **${rate} a year**. The riskier it looks, the more they want.`,
  wantedLenders: (rate: string) => `It owes more than it's worth. Together, they'd still want **${rate} a year**. The riskier it looks, the more they want.`,

  worth: "What it's worth to its owners today",
  ifThey: (rate: string) => `If people want ${rate}`,
  range: (low: string, high: string) => `Somewhere between **${low} and ${high}**, on these guesses. Change a guess and the whole range moves.`,
  about: (amount: string) => `About **${amount}**, on these guesses. Change a guess and it moves.`,
  upTo: (high: string) => `Somewhere between nothing and **${high}**, on these guesses. What it owes takes the rest.`,
  owesMore: "On these guesses it owes more than it's worth, so **nothing is left for its owners**.",
  usesCash: "On these guesses it uses up more cash than it makes, so **there's nothing here to pay for yet**.",

  /** `owes` and `spare` are null when there's nothing to take off or add. */
  whole: (whole: string, owes: string | null, spare: string | null, owners: string) => {
    const steps = [owes && `take off the ${owes} it owes`, spare && `add its ${spare} of spare cash`].filter(Boolean).join(" and ");
    return `The whole business is worth about ${whole}. ${steps[0].toUpperCase()}${steps.slice(1)}, and its owners have about ${owners}.`;
  },
  wholeOnly: (whole: string) => `It owes nothing and has no spare cash, so all ${whole} of it belongs to its owners.`,
  farOff: (share: string) => `About ${share} of that comes from the years after year 3. So before you trust this range, think hardest about how fast it grows for good.`,
  allFarOff: "All of it comes from the years after year 3. So before you trust this range, think hardest about how fast it grows for good.",
  noAnswer: (rate: string) => `At ${rate} there's no answer, because it would grow faster forever than people want back.`,
} as const;

/** The table of every step in the sums. */
export const SUMS = {
  title: "See all the sums",
  heading: "Three years of cash",
  sales: "Sales",
  costs: "Running costs",
  wear: "Wear and tear",
  profit: "Profit before tax",
  tax: "Tax",
  wearBack: "Wear and tear, added back",
  equipment: "New equipment",
  tied: "Extra money tied up",
  left: "Cash left over",
  today: "Worth today",
  added: "Adding it up",
  firstYears: "Years 1 to 3, worth today",
  laterYears: "Every year after that, worth today",
  whole: "The whole business",
  spare: "Spare cash",
  owes: "What it owes",
  owners: "Left for its owners",
  answers: "Your answers",
  range: "The range",
  worthAt: (rate: string) => `If people want ${rate} a year`,
} as const;
