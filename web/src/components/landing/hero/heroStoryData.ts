import type { LessonStep, Scene, StepLesson } from "@/generated/lesson-steps";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";

export type HeroChapterId =
  | "plain-english"
  | "live-numbers"
  | "explain-simpler"
  | "exam-check";

export interface HeroChapterMeta {
  id: HeroChapterId;
  number: number;
  shortLabel: string;
  eyebrow: string;
  title: string;
}

export const HERO_CHAPTERS: readonly HeroChapterMeta[] = [
  {
    id: "plain-english",
    number: 1,
    shortLabel: "Plain English",
    eyebrow: "Accounting · Lesson Picture",
    title: "You made $18,000. So why is there less in the bank?",
  },
  {
    id: "live-numbers",
    number: 2,
    shortLabel: "Live Models",
    eyebrow: "Foundations · Interactive Picture",
    title: "See how time and rates reshape what money is worth today",
  },
  {
    id: "explain-simpler",
    number: 3,
    shortLabel: "Simpler View",
    eyebrow: "Adaptive Pace · Everyday Analogy",
    title: 'Tap "I don\'t understand" for a clearer story',
  },
  {
    id: "exam-check",
    number: 4,
    shortLabel: "Practice Check",
    eyebrow: "Practice Check · Instant Feedback",
    title: "Confirm what you learned before moving on",
  },
] as const;

export interface CoffeeShopStep {
  step: string;
  label: string;
  amount: string;
  detail: string;
  tone: "equity" | "growth" | "debt" | "cash";
}

export const COFFEE_SHOP_STEPS: readonly CoffeeShopStep[] = [
  {
    step: "1",
    label: "Money put into the shop",
    amount: "$100,000",
    detail: "Espresso machine, counter, renovations, and opening supplies",
    tone: "equity",
  },
  {
    step: "2",
    label: "Operating profit this year",
    amount: "$20,000",
    detail: "Coffee sales minus rent, staff wages, milk, and beans",
    tone: "growth",
  },
  {
    step: "3",
    label: "Taxes set aside",
    amount: "−$5,000",
    detail: "What goes to taxes before measuring what the shop truly kept",
    tone: "debt",
  },
  {
    step: "4",
    label: "Real return on your shop",
    amount: "15%",
    detail: "$15,000 kept on $100,000 invested — above a 9% funding cost",
    tone: "cash",
  },
] as const;

export interface HeroStepSelection {
  step: LessonStep;
  courseTitle: string;
  courseShortTitle: string;
  lessonName: string;
}

export interface HeroShowcaseContent {
  plain: HeroStepSelection;
  model: HeroStepSelection;
  practice: HeroStepSelection;
}

const FALLBACK_PLAIN_STEP: LessonStep = {
  step: 1,
  title: "You made $18,000. So why is there less in the bank?",
  concept_ids: [],
  opening: [
    "First month done. You did $30,000 of work, and running the clinic cost $12,000. So you made $18,000. That's your profit.",
    "Then you check the bank. It started at $100,000 and now it's lower. Nobody stole anything. Follow the money and find out where it went.",
    "So profit is one thing, and money in the bank is another. Some patients haven't paid yet, and you bought that scanner.",
  ],
  simpler:
    "You wash a neighbor's car on Monday for $20, and he'll pay you on Friday. On Monday night you've made $20, and your pocket is still empty. Nothing is wrong. The money is on its way.",
  scene: {
    title: "Follow the clinic's money for a month",
    controls: [
      {
        type: "switch",
        id: "paid",
        label: "Every patient pays on the day",
        start: false,
      },
    ],
    values: [],
    view: {
      kind: "bridge",
      start: {
        label: "Start of month",
        value: "100000",
        tone: "auto",
      },
      moves: [
        {
          label: "Patients paid",
          value: "10000",
          tone: "auto",
        },
        {
          label: '{if(paid,"Bills paid today","Waiting for $20,000")|s}',
          value: "if(paid,20000,0)",
          tone: "auto",
        },
        {
          label: "Running costs",
          value: "-12000",
          tone: "auto",
        },
        {
          label: "The scanner",
          value: "-15000",
          tone: "auto",
        },
      ],
      end_label: "In the bank",
      fmt: "$",
    },
    say: [
      {
        when: "paid",
        text: "Now everyone has paid. You still made $18,000, but the bank is up only **$3,000**. The other $15,000 became a scanner.",
      },
      {
        when: null,
        text: "You made $18,000, yet your bank balance is down to **$83,000**. $20,000 is still with your patients, and $15,000 became a scanner.",
      },
    ],
    task: {
      text: "Get every patient to pay on the day, then check the bank.",
      done: "paid",
    },
  },
  question: {
    prompt:
      "In May, a carpenter makes $4,000, but the bank balance goes up by $9,000. Where could the extra $5,000 have come from?",
    choices: [
      {
        text: "New tools the carpenter bought in May",
        reply:
          "Tools would pull the balance down, like your scanner did. Look for something that puts money in without any new work.",
        correct: false,
      },
      {
        text: "A customer who finally paid for a job done in April",
        reply:
          "Right. That $5,000 was earned in April, when the work was done. The bank only counts it when it lands. It's your patients' unpaid bills, one month later.",
        correct: true,
      },
      {
        text: "May's work. The carpenter must have made $9,000.",
        reply:
          "It feels that way, because the money is really there. But what you make in May is May's work. Money for an older job can land in the same month.",
        correct: false,
      },
    ],
  },
  goal: "You can explain how a business makes a profit and still ends up with less cash.",
  notes: "",
  clip: null,
  sources: [],
  formula: null,
  formula_refs: [],
};

const FALLBACK_MODEL_STEP: LessonStep = {
  step: 3,
  title: "Why money today is worth more than money later",
  concept_ids: [],
  opening: [
    "Suppose a promise pays $10,000 every year for ten years. The headline adds up to $100,000, yet those dollars arrive in ten different years.",
    "Move the discount rate and years below to bring every future payment back to today. The faded tops show what the wait takes away.",
  ],
  simpler:
    "A restaurant owes you three free dinners: one tonight, one next year, one in five years. Mark each later dinner down for the wait before adding them up.",
  scene: {
    title: "What $10,000 a year is worth today",
    controls: [
      {
        type: "slider",
        id: "rate",
        label: "What a year of waiting costs",
        min: 0,
        max: 0.15,
        step: 0.01,
        start: 0.08,
        fmt: "%",
        stops: null,
      },
      {
        type: "slider",
        id: "yrs",
        label: "Years of payments",
        min: 2,
        max: 15,
        step: 1,
        start: 10,
        fmt: "yr",
        stops: null,
      },
    ],
    values: [
      { id: "worth", formula: "annuity(10000,rate,yrs)" },
      { id: "raw", formula: "10000*yrs" },
    ],
    view: {
      kind: "timeline",
      count: "yrs",
      first: 1,
      value: "10000",
      rate: "rate",
      tone: "auto",
      fmt: "$",
      unit: "Year",
      total_label: "Worth today",
    },
    say: [
      {
        when: "rate==0",
        text: "If waiting cost nothing, {yrs|yr} of $10,000 payments would be worth the full **{raw|$}**.",
      },
      {
        when: "rate>=10%",
        text: "At {rate|%}, waiting shrinks the far-off years sharply — the {raw|$} total is worth **{worth|$}** today.",
      },
      {
        when: null,
        text: "Mark each payment down at {rate|%} for its wait: {yrs|yr} of $10,000 is worth **{worth|$}** today.",
      },
    ],
    task: {
      text: "Find the one rate that makes the headline total true.",
      done: "rate==0",
    },
  },
  question: {
    prompt:
      "A solar roof costs $10,000 and will save you $1,000 a year for ten years. Does it pay for itself?",
    choices: [
      {
        text: "Yes. Ten years at $1,000 a year makes $10,000.",
        reply:
          "The sum is right, yet it treats $1,000 in year ten like $1,000 today. Slide the cost of waiting to 0% to see what that assumes.",
        correct: false,
      },
      {
        text: "No. Later savings are worth less than cash today.",
        reply:
          "Right. At 5% a year, those ten savings are worth about $7,700 today, while you hand over $10,000 up front.",
        correct: true,
      },
      {
        text: "Yes, unless you have to borrow the money.",
        reply:
          "Your own $10,000 has a cost too because it could earn a return elsewhere. Either way, later savings are worth less today.",
        correct: false,
      },
    ],
  },
  goal: "You can explain why cash spread across future years is worth less than its headline total.",
  notes: "",
  clip: null,
  sources: [],
  formula: null,
  formula_refs: [],
};

const FALLBACK_PRACTICE_STEP: LessonStep = {
  step: 2,
  title: "Same clinic, three different pages",
  concept_ids: [],
  opening: [
    "No single page can tell you everything about your clinic. So accountants write three.",
    "The **income statement** covers a stretch of time, the **balance sheet** is a photo of one day, and the **cash flow statement** explains why the bank balance moved.",
  ],
  simpler:
    "Look back at a trip you took. One page says how good it was. One is a photo of your suitcase on the last day. One lists every time you opened your wallet.",
  scene: {
    title: "The same month, on each page",
    controls: [
      {
        type: "pick",
        id: "page",
        label: "Which page?",
        options: [
          { value: "made", label: "What it earned" },
          { value: "have", label: "What it has" },
          { value: "cash", label: "Where cash went" },
        ],
        start: "made",
      },
    ],
    values: [],
    view: {
      kind: "receipt",
      heading:
        '{pick(page,"made","Income statement","have","Balance sheet","cash","Cash flow statement")|s}',
      lines: [
        {
          label:
            '{pick(page,"made","Work you did","have","Cash in the bank","cash","Patients paid you")|s}',
          value: 'pick(page,"made",30000,"have",83000,"cash",10000)',
          role: "plus",
          term: null,
        },
        {
          label:
            '{pick(page,"made","Running costs","have","Patients still owe you","cash","Running costs")|s}',
          value: 'pick(page,"made",-12000,"have",20000,"cash",-12000)',
          role: "plus",
          term: null,
        },
        {
          label:
            '{pick(page,"made","Scanner: lasts for years","have","The scanner","cash","Bought the scanner")|s}',
          value: 'pick(page,"made",0,"have",15000,"cash",-15000)',
          role: "plus",
          term: null,
        },
        {
          label:
            '{pick(page,"made","Profit this month","have","Everything you have","cash","Change in the bank")|s}',
          value: 'pick(page,"made",18000,"have",118000,"cash",-17000)',
          role: "total",
          term: null,
        },
      ],
      fmt: "$",
    },
    say: [
      {
        when: 'page=="made"',
        text: "This page asks: did the month's work pay off? Yes, by **$18,000**.",
      },
      {
        when: 'page=="have"',
        text: "This page asks: what do you have tonight? **$118,000**. You owe the bank $30,000 of it, and $88,000 is yours.",
      },
      {
        when: null,
        text: "This page asks: why did the bank balance change? It's **down $17,000**, mostly because of the scanner.",
      },
    ],
    task: {
      text: "Find the page where this month looks like a bad one.",
      done: 'page=="cash"',
    },
  },
  question: {
    prompt:
      'A supplier asks, "Is your clinic earning more than it was last month?" Which page do you show them?',
    choices: [
      {
        text: "The cash flow statement",
        reply:
          "Cash can jump because you borrowed, or drop because you bought a scanner. Neither tells the supplier what you're earning.",
        correct: false,
      },
      {
        text: "The income statement",
        reply:
          "Right. It covers a stretch of time and shows what you earned in it. Put two months side by side and you have your answer.",
        correct: true,
      },
      {
        text: "The balance sheet",
        reply:
          "That's a photo of one day. It shows what you have, and it can't show how hard the month worked to get it there.",
        correct: false,
      },
    ],
  },
  goal: "You can pick the right page for the question you're asking.",
  notes: "",
  clip: null,
  sources: [],
  formula: null,
  formula_refs: [],
};

interface LessonMeta {
  courseTitle: string;
  courseShortTitle: string;
  lessonName: string;
}

function describeLesson(lessonId?: string): LessonMeta {
  if (lessonId) {
    const normalized = lessonId.startsWith("session.") ? lessonId : `session.${lessonId}`;
    for (const course of COURSE_CATALOG) {
      const match = course.lessons.find(
        (lesson) => lesson.id === lessonId || lesson.id === normalized,
      );
      if (match) {
        return {
          courseTitle: course.title,
          courseShortTitle: course.shortTitle,
          lessonName: match.name,
        };
      }
    }
  }
  return {
    courseTitle: "Accounting",
    courseShortTitle: "Accounting",
    lessonName: "Why profit isn't the same as cash",
  };
}

export function hasSliderControl(scene: Scene): boolean {
  return scene.controls.some((control) => control.type === "slider");
}

function pickModelFromLessons(lessons: readonly StepLesson[]): HeroStepSelection | null {
  const candidates: Array<{ lesson: StepLesson; step: LessonStep }> = [];
  for (const lesson of lessons) {
    for (const step of lesson.steps) {
      candidates.push({ lesson, step });
    }
  }
  if (candidates.length === 0) return null;

  const chosen =
    candidates.find(
      ({ step }) => step.scene.view.kind === "timeline" && hasSliderControl(step.scene),
    ) ??
    candidates.find(
      ({ step }) => step.scene.view.kind === "curve" && hasSliderControl(step.scene),
    ) ??
    candidates.find(({ step }) => hasSliderControl(step.scene)) ??
    candidates[0];

  return {
    step: chosen.step,
    ...describeLesson(chosen.lesson.session_id),
  };
}

/**
 * Picks distinct, real lesson steps for the showcase tabs from passed props.
 * Falls back cleanly to other steps of `tried` when `showcaseLessons` is omitted,
 * and to self-contained typed scenes when neither prop is provided.
 */
export function resolveHeroShowcaseContent(
  tried?: StepLesson,
  showcaseLessons?: readonly StepLesson[],
): HeroShowcaseContent {
  const validShowcase = (showcaseLessons ?? []).filter((lesson) => lesson.steps.length > 0);
  const primaryLesson =
    tried && tried.steps.length > 0 ? tried : validShowcase[0];

  const plain: HeroStepSelection = primaryLesson
    ? {
        step: primaryLesson.steps[0],
        ...describeLesson(primaryLesson.session_id),
      }
    : {
        step: FALLBACK_PLAIN_STEP,
        courseTitle: "Accounting",
        courseShortTitle: "Accounting",
        lessonName: "Why profit isn't the same as cash",
      };

  const distinctLessons = validShowcase.filter(
    (lesson) => lesson.session_id !== primaryLesson?.session_id,
  );
  const modelFromOtherLesson = pickModelFromLessons(distinctLessons);

  let model: HeroStepSelection;
  let modelUsesPrimaryLesson = false;

  if (modelFromOtherLesson) {
    model = modelFromOtherLesson;
  } else if (primaryLesson && primaryLesson.steps.length > 1) {
    const otherSteps = primaryLesson.steps.filter((step) => step.step !== plain.step.step);
    const preferredStep =
      otherSteps.find((step) => hasSliderControl(step.scene)) ??
      otherSteps[otherSteps.length - 1] ??
      primaryLesson.steps[0];
    model = {
      step: preferredStep,
      ...describeLesson(primaryLesson.session_id),
    };
    modelUsesPrimaryLesson = true;
  } else {
    model = {
      step: FALLBACK_MODEL_STEP,
      courseTitle: "Foundations of Finance",
      courseShortTitle: "Foundations",
      lessonName: "Why money later is worth less",
    };
  }

  let practice: HeroStepSelection;
  if (primaryLesson) {
    const remainingStep = primaryLesson.steps.find(
      (step) =>
        step.step !== plain.step.step &&
        (!modelUsesPrimaryLesson || step.step !== model.step.step),
    );
    const chosenPracticeStep =
      remainingStep ??
      primaryLesson.steps.find((step) => step.step !== plain.step.step) ??
      primaryLesson.steps[0];
    practice = {
      step: chosenPracticeStep,
      ...describeLesson(primaryLesson.session_id),
    };
  } else {
    practice = {
      step: FALLBACK_PRACTICE_STEP,
      courseTitle: "Accounting",
      courseShortTitle: "Accounting",
      lessonName: "Why profit isn't the same as cash",
    };
  }

  return { plain, model, practice };
}
