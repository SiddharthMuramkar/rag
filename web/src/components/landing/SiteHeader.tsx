"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  DiversifiedLogo,
  StudioPillLink,
  swissButtonClass,
} from "@/components/brand/BrandMark";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/components/workspace/cn";
import { WIDGET_NAMES } from "@/lib/a2ui/schemas";

const SCROLL_THRESHOLD = 8;
const DESKTOP_MEDIA_QUERY = "(min-width: 48rem)";
const NON_INTERACTIVE_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "TEMPLATE"]);
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
}

const NAV_LINKS = [
  { href: "/curriculum", label: "Curriculum" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/widgets", label: "Widgets" },
  { href: "/learn", label: "Studio" },
] as const;

const STUDIO_QUICK_LINKS = [
  {
    href: "/learn/accounting",
    label: "Course 01 · Accounting",
    meta: "Beginner start · statements & cash flows",
  },
  {
    href: "/learn/valuation",
    label: "Course 05 · Valuation",
    meta: "Intrinsic DCF, WACC & multiples",
  },
  {
    href: "/learn",
    label: "7-Class Journey Map",
    meta: "45 sequential lessons · Mastery Tests",
  },
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

type StaggerStyle = CSSProperties & {
  "--stagger-index"?: number;
  "--stagger-dur"?: string;
};

function staggerStyle(index: number, duration = "0.32s"): StaggerStyle {
  return { "--stagger-index": index, "--stagger-dur": duration };
}

function subscribeScroll(onStoreChange: () => void): () => void {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  return () => {
    window.removeEventListener("scroll", onStoreChange);
  };
}

function getScrollSnapshot(): boolean {
  return typeof window !== "undefined" && window.scrollY > SCROLL_THRESHOLD;
}

function getServerScrollSnapshot(): boolean {
  return false;
}

/**
 * Floating 54px frosted-glass navigation bar aligned to the Rex pane edge,
 * paired with a full-screen mobile slide-in navigation sheet below 768px.
 */
export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    getScrollSnapshot,
    getServerScrollSnapshot,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const desktopNavFirstLinkRef = useRef<HTMLAnchorElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeReasonRef = useRef<"none" | "dismiss" | "desktop">("none");

  const closeMenu = useCallback(() => {
    closeReasonRef.current = "none";
    setMenuOpen(false);
  }, []);

  const dismissMenuAndRestoreFocus = useCallback(() => {
    closeReasonRef.current = "dismiss";
    setMenuOpen(false);
  }, []);

  const toggleMenu = useCallback(() => {
    setMenuOpen((open) => {
      if (open) {
        closeReasonRef.current = "none";
        return false;
      }
      if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia(DESKTOP_MEDIA_QUERY).matches
      ) {
        return false;
      }
      return true;
    });
  }, []);

  const handleSheetCtaClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (event.target instanceof Element && event.target.closest("a")) {
        closeMenu();
      }
    },
    [closeMenu],
  );

  // Lock body scroll while the mobile sheet is open and restore previous value on close/unmount.
  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  // Make background inert, focus dialog on open, trap Tab focus, and dismiss on Escape or md breakpoint.
  useEffect(() => {
    if (!menuOpen) return;

    const dialog = dialogRef.current;
    const menuButton = menuButtonRef.current;
    const desktopFirstLink = desktopNavFirstLinkRef.current;
    const inertRecords: Array<{
      el: HTMLElement;
      hadInert: boolean;
      prevAriaHidden: string | null;
    }> = [];

    let current: HTMLElement | null = dialog;
    while (current && current !== document.body) {
      const parent = current.parentElement;
      if (!parent) break;
      for (const child of Array.from(parent.children)) {
        if (
          child === current ||
          !(child instanceof HTMLElement) ||
          NON_INTERACTIVE_TAGS.has(child.tagName)
        ) {
          continue;
        }
        inertRecords.push({
          el: child,
          hadInert: child.hasAttribute("inert"),
          prevAriaHidden: child.getAttribute("aria-hidden"),
        });
        child.setAttribute("inert", "");
        child.setAttribute("aria-hidden", "true");
      }
      current = parent;
    }

    if (dialog) {
      const focusables = getFocusableElements(dialog);
      (focusables[0] ?? dialog).focus();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeReasonRef.current = "dismiss";
        setMenuOpen(false);
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (event.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    let mediaQueryList: MediaQueryList | null = null;
    function handleMediaChange(event: MediaQueryListEvent) {
      if (event.matches) {
        closeReasonRef.current = "desktop";
        setMenuOpen(false);
      }
    }
    if (typeof window.matchMedia === "function") {
      mediaQueryList = window.matchMedia(DESKTOP_MEDIA_QUERY);
      mediaQueryList.addEventListener?.("change", handleMediaChange);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      mediaQueryList?.removeEventListener?.("change", handleMediaChange);

      // Restore background inertness BEFORE focusing the opener button so focus succeeds.
      for (const { el, hadInert, prevAriaHidden } of inertRecords) {
        if (!hadInert) {
          el.removeAttribute("inert");
        }
        if (prevAriaHidden === null) {
          el.removeAttribute("aria-hidden");
        } else {
          el.setAttribute("aria-hidden", prevAriaHidden);
        }
      }

      const closeReason = closeReasonRef.current;
      closeReasonRef.current = "none";
      if (closeReason === "dismiss") {
        if (menuButton?.isConnected) {
          menuButton.focus();
        }
      } else if (closeReason === "desktop") {
        if (desktopFirstLink?.isConnected) {
          desktopFirstLink.focus();
        }
      }
    };
  }, [menuOpen]);

  return (
    <>
      <header
        data-scrolled={scrolled ? "true" : "false"}
        className="rex-glass-nav sticky top-0 z-40 h-[54px] w-full"
      >
        <div className="h-full w-full px-[calc(var(--pane-gap)+var(--pane-inset))]">
          <div className="mx-auto flex h-full w-full max-w-[1240px] items-center justify-between gap-4">
            <Link
              href="/"
              aria-label="Diversified home"
              onClick={closeMenu}
              className="inline-flex shrink-0 items-center rounded-full py-1"
            >
              <DiversifiedLogo compact />
            </Link>

            <nav
              aria-label="Primary"
              className="hidden items-center gap-1.5 md:flex lg:gap-2.5"
            >
              {NAV_LINKS.map((item, index) => {
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    ref={index === 0 ? desktopNavFirstLinkRef : undefined}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className="rex-route-link"
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-2">
              <AuthNavControl variant="header" className="hidden md:inline-flex" />
              <Link
                href="/learn"
                className={swissButtonClass("primary-sm", "hidden md:inline-flex")}
              >
                Start learning
              </Link>
              <ThemeToggle />
              <button
                ref={menuButtonRef}
                type="button"
                onClick={toggleMenu}
                aria-label={
                  menuOpen ? "Close navigation menu" : "Open navigation menu"
                }
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-sheet"
                className={cn(
                  "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--ink)] transition-[background-color,box-shadow,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:bg-[var(--fill-soft-hover)] active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100 md:hidden",
                  scrolled &&
                    !menuOpen &&
                    "ring-1 ring-[var(--rule)] shadow-[0_2px_8px_-2px_rgba(24,29,22,0.14)] dark:shadow-[0_2px_10px_-2px_rgba(0,0,0,0.45)]",
                )}
              >
                <span className="relative h-4 w-4" aria-hidden="true">
                  <span
                    className={cn(
                      "absolute top-[calc(50%-0.75px)] left-0 h-[1.5px] w-4 rounded-full bg-current transition-transform duration-[320ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
                      menuOpen
                        ? "translate-y-0 rotate-45"
                        : "-translate-y-[3.25px] rotate-0",
                    )}
                  />
                  <span
                    className={cn(
                      "absolute top-[calc(50%-0.75px)] left-0 h-[1.5px] w-4 rounded-full bg-current transition-transform duration-[320ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
                      menuOpen
                        ? "translate-y-0 -rotate-45"
                        : "translate-y-[3.25px] rotate-0",
                    )}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <div
          ref={dialogRef}
          id="mobile-nav-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          tabIndex={-1}
          className="fixed inset-0 z-50 flex flex-col justify-between gap-8 overflow-y-auto bg-[var(--paper)] px-[calc(var(--pane-gap)+var(--pane-inset))] py-6 md:hidden"
        >
          <div className="flex flex-col gap-6">
            <div
              className="rex-stagger-in flex items-center justify-between gap-4"
              style={staggerStyle(0, "0.28s")}
            >
              <DiversifiedLogo orientation="vertical" compact />
              <div className="flex items-center gap-3">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
                  Navigation
                </p>
                <button
                  type="button"
                  onClick={dismissMenuAndRestoreFocus}
                  aria-label="Dismiss menu"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--ink)] transition-[background-color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:bg-[var(--fill-soft-hover)] active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>

            <nav
              aria-label="Mobile sections"
              className="rex-stagger-in flex flex-col"
              style={staggerStyle(1, "0.32s")}
            >
              {NAV_LINKS.map((item) => {
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={closeMenu}
                    className={cn(
                      "group flex items-center justify-between border-b border-[var(--rule)] py-3 font-display text-[22px] font-medium leading-[1.3] tracking-[-0.025em] transition-colors duration-150 hover:text-[var(--ink)] focus-visible:text-[var(--ink)]",
                      active ? "text-[var(--ink)]" : "text-[var(--rex-ink-2)]",
                    )}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <span>{item.label}</span>
                      {active ? (
                        <span className="inline-flex items-center rounded-full bg-[var(--fill-soft-hover)] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink)]">
                          Current
                        </span>
                      ) : null}
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-[220ms] ease-[var(--ease-spring)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--ink)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </nav>

            <div
              className="rex-stagger-in flex flex-col gap-2.5 pt-1"
              style={staggerStyle(2, "0.34s")}
            >
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--muted)]">
                Quick-launch studio
              </p>
              <div className="grid grid-cols-1 gap-2">
                {STUDIO_QUICK_LINKS.map((course) => (
                  <Link
                    key={course.href}
                    href={course.href}
                    onClick={closeMenu}
                    className="group flex items-center justify-between gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5 transition-[border-color,background-color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)]"
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[14px] font-medium leading-[1.3] text-[var(--ink)]">
                        {course.label}
                      </span>
                      <span className="text-[12.5px] leading-[1.35] text-[var(--muted)]">
                        {course.meta}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-[220ms] ease-[var(--ease-spring)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--ink)] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <div
            className="rex-stagger-in flex flex-col gap-3 pt-2"
            style={staggerStyle(3, "0.36s")}
            onClickCapture={handleSheetCtaClick}
          >
            <AuthNavControl variant="mobile" />
            <StudioPillLink href="/learn" showBars className="w-fit">
              Start learning
            </StudioPillLink>
            <p className="text-[12.5px] leading-[1.4] text-[var(--muted)]">
              7 sequential Damodaran classes · {WIDGET_NAMES.length} live pure-SVG financial labs.
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
