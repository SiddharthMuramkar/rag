// Privacy and terms. Every sentence here is a promise, so change it together with the code it describes, and the other way
// round. What's missing on purpose, because only the owner can say it: who runs the site, how to reach them, how to have an
// account deleted, how long things are kept, and any legal terms.

import { ATTRIBUTION } from "./landing";

export interface LegalText {
  title: string;
  metaDescription: string;
  /** Under the title, in place of an introduction. */
  lead: string;
  sections: ReadonlyArray<{
    title: string;
    text: readonly string[];
    /** What something is, then who or where. */
    list?: ReadonlyArray<readonly [what: string, where: string]>;
    after?: string;
  }>;
}

export const LEGAL_UPDATED = "Last updated December 2026";

export const PRIVACY: LegalText = {
  title: "Privacy",
  metaDescription: "What Diversified keeps about you, who helps us run it, and what we never do.",
  lead: "What we keep about you, where it goes, and what we never do.",
  sections: [
    {
      title: "If you don't sign in",
      text: ["You can read the home page, look through every lesson's title and try a step without an account. What you pick and move in that step stays in your browser."],
    },
    {
      title: "When you sign in",
      text: [
        "You sign in with Google, through a service called WorkOS. That gives us your name, your email address and an account number.",
        "Our own database keeps only the number. Your name and email address stay with WorkOS, and in the cookie that keeps you signed in.",
      ],
    },
    {
      title: "What we keep while you learn",
      text: ["We keep this under your account number, so you can stop anywhere and carry on later:"],
      list: [
        ["Your lessons", "The step you reached, the answers you picked, how you left each picture, and what you finished"],
        ["Your short tests", "Your answers and your results"],
        ["The tutor", "What you asked, what it said, and how many questions you ask"],
        ["What you know", "Our best guess at what you can do by now, and what you've mixed up"],
        ["Practice", "The company you picked, what you decided and what you wrote"],
        ["Your choices", "Whether every lesson is open to you"],
        ["The earlier course", "Your lessons and results, if you took it before it was rewritten"],
      ],
    },
    {
      title: "When you ask the tutor",
      text: [
        "Your question goes to a company that runs an AI model, and the model writes the reply. So that it makes sense, we send some of your lesson with it: the step you're on, how you left the picture, the answer you picked, the last few things you two said, and the ideas you've met so far. We never add your name or your email address.",
        "The words of your question also go to a search service, to find the part of a class that answers it. We keep a list of those searches, without who asked. So please leave anything private out of your questions.",
        "What you write in a practice goes to an AI model too. Your answers in lessons and short tests are checked without one.",
      ],
    },
    {
      title: "Video clips",
      text: ["The professor's clips are on YouTube. Nothing loads from there until you tap play. From then on YouTube can see that you're watching."],
    },
    {
      title: "When something breaks",
      text: ["We keep a technical record of how the site is doing: which page or request it was, how long it took, and what went wrong. Your questions and answers aren't in it."],
    },
    {
      title: "Who helps us run it",
      text: ["These companies do part of the work:"],
      list: [
        ["Google and WorkOS", "Signing you in"],
        ["Vercel", "Running the site, so it sees your internet address, as any website's host does"],
        ["Neon", "Keeping the database"],
        ["AI model companies", "Writing the tutor's replies"],
        ["Pinecone", "Searching the classes"],
        ["Logfire", "Keeping the record of errors and slow pages"],
        ["YouTube", "Playing clips, once you tap play"],
      ],
    },
    {
      title: "What stays on your device",
      text: ["One cookie keeps you signed in. Another lasts ten minutes, while you're signing in. Signing out removes them. Your browser also remembers:"],
      list: [
        ["Light or dark", "Saved as ragbot-theme"],
        ["Your progress, so pages open quickly", "Saved as diversified:progress"],
        ["Where you were in a lesson or a practice, and a question the tutor hasn't answered yet", "Saved as diversified:lesson and diversified:practice"],
        ["What you're typing to the tutor, until you close the tab", "Saved as diversified:typing"],
        ["Answers in a test you haven't finished", "Saved as diversified:test"],
        ["What you typed into Value a business yourself", "Saved as diversified:guided-valuation and diversified:fcff-valuator"],
      ],
      after: "Signing out takes your progress, your lessons, your practice and what you were typing off this device. The rest stays until you clear it. The numbers you typed into Value a business yourself never leave this device.",
    },
    {
      title: "What we never do",
      text: ["We never sell your information. There are no ads here, no ad trackers, and nothing from another company that counts or follows visitors."],
    },
  ],
};

export const TERMS: LegalText = {
  title: "Terms of use",
  metaDescription: "What Diversified is for, what it isn't, and what we ask of you.",
  lead: "What this is for, what it isn't, and what we ask of you.",
  sections: [
    {
      title: "It's for learning",
      text: ["Diversified teaches how money and businesses work. Nothing here is advice about your own money, investments, tax or legal affairs. Nobody here will tell you to buy, keep or sell anything, and that includes the tutor."],
    },
    {
      title: "Real companies are examples",
      text: ["When a lesson uses a real company, it's there to explain an idea. The numbers come from some day in the past. They aren't today's, and they aren't a tip."],
    },
    {
      title: "What it costs",
      text: ["Nothing here asks you for money today, and there's no payment page."],
    },
    {
      title: "Your account",
      text: ["Signing in makes you an account, so we can keep your place. Please keep it to yourself, and don't do anything that breaks the site or spoils it for somebody else."],
    },
    {
      title: "Things can go wrong",
      text: ["We work to keep the lessons right and the site running, but lessons change and mistakes happen. The tutor can be wrong too. Check anything important before you rely on it."],
    },
    {
      title: "Where the lessons come from",
      text: [ATTRIBUTION],
    },
  ],
};
