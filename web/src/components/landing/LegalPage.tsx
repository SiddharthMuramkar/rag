import { AppHeader } from "@/components/chrome/AppHeader";
import { SiteFooter } from "./SiteFooter";

export interface LegalSection {
  readonly title: string;
  readonly body: string;
}

export interface LegalPageProps {
  title: string;
  sections: readonly LegalSection[];
}

/** Shared layout for the Privacy and Terms pages: quiet header, plain sections, site footer. */
export function LegalPage({ title, sections }: LegalPageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <AppHeader variant="public" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[740px] flex-1 px-5 py-12 outline-none"
      >
        <h1 className="font-display text-[clamp(28px,4vw,40px)] font-semibold leading-[1.08] tracking-[-0.032em]">
          {title}
        </h1>
        <div className="mt-8 space-y-7 border-t border-[var(--rule)] pt-7">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">
                {section.title}
              </h2>
              <p className="mt-2 text-[17px] leading-[1.65] text-[var(--ink-2)]">{section.body}</p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
