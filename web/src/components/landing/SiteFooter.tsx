import Link from "next/link";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ATTRIBUTION, DISCLAIMER, FOOTER } from "@/copy/landing";
import { BRAND } from "@/copy/strings";

const FOOTER_LINK =
  "inline-flex min-h-[44px] items-center rounded-md px-1 text-[15px] text-[var(--ink-2)] transition-colors hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

const LEGAL_LINK =
  "inline-flex min-h-[44px] items-center rounded-md px-1 text-[14px] text-[var(--muted)] transition-colors hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

/** Concise editorial footer: brand, navigation, educational disclaimer, attribution, and legal links. */
export function SiteFooter() {
  return (
    <footer aria-label={FOOTER.label} className="px-[var(--pane-gap)] pb-6">
      <div className="rex-pane px-[var(--pane-inset)] py-10 sm:py-12">
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <Link
              href="/"
              aria-label={BRAND.homeLabel}
              className="inline-flex min-h-[44px] w-fit items-center rounded-md py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            >
              <DiversifiedLogo compact />
            </Link>
            <nav aria-label={FOOTER.linksLabel}>
              <ul className="flex flex-wrap gap-x-5 gap-y-1">
                {FOOTER.links.map((link) => (
                  <li key={link.href}>
                    {link.href.includes("#") ? (
                      <a href={link.href} className={FOOTER_LINK}>
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className={FOOTER_LINK}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="flex flex-col gap-3 border-t border-[var(--rule)] pt-5 text-[14px] leading-[1.6] text-[var(--muted)]">
            <p className="font-medium text-[var(--ink-2)]">{DISCLAIMER}</p>
            <p className="max-w-[78ch]">{ATTRIBUTION}</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
              <li>
                <Link href="/privacy" className={LEGAL_LINK}>
                  {FOOTER.privacy}
                </Link>
              </li>
              <li>
                <Link href="/terms" className={LEGAL_LINK}>
                  {FOOTER.terms}
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
