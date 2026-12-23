// The reading page behind Privacy and Terms.

import { LEGAL_UPDATED, type LegalText } from "@/copy/legal";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

export function LegalPage({ text }: { text: LegalText }) {
  return (
    <div className="pl site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="site-read outline-none">
        <h1 className="pl-title">{text.title}</h1>
        <p className="pl-text">{text.lead}</p>
        <p className="site-date">{LEGAL_UPDATED}</p>
        {text.sections.map((s) => (
          <section key={s.title}>
            <h2>{s.title}</h2>
            {s.text.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {s.list ? <dl>{s.list.map(([what, where]) => <div key={what}><dt>{what}</dt><dd>{where}</dd></div>)}</dl> : null}
            {s.after ? <p>{s.after}</p> : null}
          </section>
        ))}
      </main>
      <SiteFooter />
    </div>
  );
}
