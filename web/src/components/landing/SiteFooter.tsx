import Link from "next/link";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { BRAND } from "@/copy/strings";
import { ATTRIBUTION, DISCLAIMER, FOOTER } from "@/copy/landing";

// Ported from aed6411 SiteFooter: brand, a few page links, the disclaimer and legal links.
export function SiteFooter() {
  return (
    <footer aria-label={FOOTER.label} className="px-[var(--pane-gap)] pb-6">
      <div className="rex-pane px-[var(--pane-inset)] py-12">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
            <Link href="/" aria-label={BRAND.homeLabel} className="inline-flex min-h-[32px] w-fit items-center rounded-full py-1">
              <DiversifiedLogo compact />
            </Link>
            <nav aria-label={FOOTER.linksLabel}>
              <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-[var(--ink-2)]">
                {FOOTER.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} className="inline-flex min-h-[32px] items-center py-1 transition-colors hover:text-[var(--ink)]">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
          <div className="flex flex-col gap-3 border-t border-[var(--rule)] pt-5 text-[14px] leading-[1.6] text-[var(--muted)]">
            <p className="font-medium text-[var(--ink-2)]">{DISCLAIMER}</p>
            <p>{ATTRIBUTION}</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              <li>
                <Link href="/privacy" className="inline-flex min-h-[32px] items-center py-1 transition-colors hover:text-[var(--ink)]">
                  {FOOTER.privacy}
                </Link>
              </li>
              <li>
                <Link href="/terms" className="inline-flex min-h-[32px] items-center py-1 transition-colors hover:text-[var(--ink)]">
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
