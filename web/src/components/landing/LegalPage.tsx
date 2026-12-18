import { AppHeader } from "@/components/chrome/AppHeader";
import { SiteFooter } from "./SiteFooter";

export interface LegalSection {
  readonly title: string;
  readonly body: string;
}

export interface LegalPageProps {
  title: string;
  intro?: string;
  sections: readonly LegalSection[];
}

/** Shared layout for the Privacy and Terms pages: quiet header, plain sections, site footer. */
export function LegalPage({ title, intro, sections }: LegalPageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <AppHeader variant="public" />
      <main
        id="main-content"
        tabIndex={-1}
        data-public-surface=""
        className="mx-auto w-full max-w-[760px] flex-1 px-4 py-12 outline-none sm:px-6 sm:py-16"
      >
        <h1 className="font-display text-[clamp(30px,4.2vw,44px)] font-semibold leading-[1.08] tracking-[-0.032em] text-[var(--ink)]">
          {title}
        </h1>
        {intro ? (
          <p className="mt-4 max-w-[60ch] text-[17px] leading-[1.6] text-[var(--ink-2)]">
            {intro}
          </p>
        ) : null}
        <div className="mt-8 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
          {sections.map((section) => (
            <section key={section.title} className="py-6 first:pt-7">
              <h2 className="font-display text-[20px] font-semibold leading-[1.28] tracking-[-0.02em] text-[var(--ink)]">
                {section.title}
              </h2>
              <p className="mt-2.5 text-[16.5px] leading-[1.68] text-[var(--ink-2)]">
                {section.body}
              </p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
