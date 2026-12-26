"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BarChart3, BookOpen, History, Moon, Sun, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { AuthNavControl, type AuthMenuItem } from "@/components/auth/AuthNavControl";
import { AuthOrThemeSlot } from "@/components/auth/AuthOrThemeSlot";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import {
  DiversifiedBarsIcon,
  DiversifiedLogo,
  swissButtonClass,
} from "@/components/brand/BrandMark";
import { useTheme } from "@/components/theme/theme";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ACCOUNT_MENU, BRAND, NAV } from "@/copy/glass/strings";
import { cn } from "@/lib/cn";
import {
  CURRICULUM_HREF,
  HISTORY_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
} from "@/lib/curriculum/courseCatalog";

export type SiteHeaderNav =
  | "home"
  | "courses"
  | "curriculum"
  | "how-it-works"
  | "login"
  | "progress";

export interface SiteHeaderProps {
  /** Active section (NEW caller prop, e.g. at="courses" or at="login"). */
  at?: SiteHeaderNav;
  /** Optional alias matching older public header callers. */
  activeNav?: SiteHeaderNav;
}

const SCROLL_THRESHOLD = 8;
const DESKTOP_MEDIA_QUERY = "(min-width: 48rem)";
const NON_INTERACTIVE_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "TEMPLATE"]);
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
}

const NAV_LINKS = [
  { href: CURRICULUM_HREF, label: NAV.curriculum },
  { href: HOW_IT_WORKS_HREF, label: NAV.howItWorks },
] as const;

const MOBILE_NAV_LINKS = [
  { href: CURRICULUM_HREF, label: NAV.curriculum },
  { href: HOW_IT_WORKS_HREF, label: NAV.howItWorks },
  { href: JOURNEY_HREF, label: "All Lessons" },
] as const;

const PROGRESS_LINK = { href: PROGRESS_HREF, label: NAV.progress } as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isNavLinkActive(
  href: string,
  pathname: string,
  explicitLocation?: SiteHeaderNav,
): boolean {
  if (explicitLocation !== undefined) {
    if (explicitLocation === "courses" || explicitLocation === "curriculum") {
      return href === CURRICULUM_HREF;
    }
    if (explicitLocation === "how-it-works") {
      return href === HOW_IT_WORKS_HREF;
    }
    if (explicitLocation === "progress") {
      return href === PROGRESS_HREF;
    }
    return false;
  }
  return isRouteActive(pathname, href);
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
 * Floating 54px Liquid Glass navigation bar with calm, minimal links,
 * quiet signed-in account chrome, and an accessible Liquid Glass mobile drawer.
 */
export function SiteHeader({ at, activeNav }: SiteHeaderProps = {}) {
  const pathname = usePathname() ?? "/";
  const explicitLocation = at ?? activeNav;
  const isLoginPage = explicitLocation === "login" || (explicitLocation === undefined && pathname === "/login");

  const auth = useDiversifiedAuth();
  const [theme, setTheme] = useTheme();
  const isSignedIn = auth.enabled && Boolean(auth.user);
  const showStandaloneThemeToggle = !isSignedIn;
  const hideSignInLink = isLoginPage && !auth.user;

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

  const accountMenuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "lessons",
        label: "Go to Lessons",
        href: JOURNEY_HREF,
        icon: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "progress",
        label: NAV.progress,
        href: PROGRESS_HREF,
        icon: <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "history",
        label: ACCOUNT_MENU.history,
        href: HISTORY_HREF,
        icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
      },
    ],
    [],
  );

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
          NON_INTERACTIVE_TAGS.has(child.tagName) ||
          child.hasAttribute("data-sheet-backdrop")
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

  const desktopLinks = auth.user ? [...NAV_LINKS, PROGRESS_LINK] : NAV_LINKS;
  const mobileLinks = auth.user ? [...MOBILE_NAV_LINKS, PROGRESS_LINK] : MOBILE_NAV_LINKS;

  return (
    <>
      <header
        data-scrolled={scrolled ? "true" : "false"}
        className="rex-glass-nav lg-glass-bar sticky top-0 z-40 h-[54px] w-full"
      >
        <div className="h-full w-full px-[calc(var(--pane-gap)+var(--pane-inset))]">
          <div className="mx-auto flex h-full w-full max-w-[1240px] items-center justify-between gap-4">
            <Link
              href="/"
              aria-label={BRAND.homeLabel}
              onClick={closeMenu}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-full py-1"
            >
              <DiversifiedLogo compact />
            </Link>

            <nav
              aria-label="Primary"
              className="lg-glass-segment hidden h-9 items-center gap-0.5 rounded-full p-[3px] md:inline-flex"
            >
              {desktopLinks.map((item, index) => {
                const active = isNavLinkActive(item.href, pathname, explicitLocation);
                return (
                  <Link
                    key={item.href}
                    ref={index === 0 ? desktopNavFirstLinkRef : undefined}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "rex-route-link h-full px-3.5 py-0 text-[13.5px] after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0",
                      active && "lg-glass-segment-active",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-2.5">
              {isSignedIn ? (
                <AuthOrThemeSlot
                  variant="header"
                  returnTo={JOURNEY_HREF}
                  className="hidden md:inline-flex"
                  extraMenuItems={accountMenuItems}
                />
              ) : !hideSignInLink ? (
                <AuthNavControl
                  variant="header"
                  returnTo={JOURNEY_HREF}
                  className="hidden md:inline-flex"
                />
              ) : null}
              <Link
                href={JOURNEY_HREF}
                className={swissButtonClass(
                  "primary-sm",
                  "hidden md:inline-flex relative after:content-[''] after:absolute after:-inset-y-1.5 after:inset-x-0",
                )}
              >
                Start Learning
              </Link>
              {showStandaloneThemeToggle ? <ThemeToggle /> : null}
              <button
                ref={menuButtonRef}
                type="button"
                onClick={toggleMenu}
                aria-label={menuOpen ? NAV.menuClose : NAV.menuOpen}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-sheet"
                className="lg-btn-icon h-9 w-9 shrink-0 text-[var(--ink)] md:hidden"
              >
                <span className="relative h-4 w-4" aria-hidden="true">
                  <span
                    className={cn(
                      "absolute top-[calc(50%-0.75px)] left-0 h-[1.5px] w-4 rounded-full bg-current transition-transform duration-[320ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
                      menuOpen ? "translate-y-0 rotate-45" : "-translate-y-[3.25px] rotate-0",
                    )}
                  />
                  <span
                    className={cn(
                      "absolute top-[calc(50%-0.75px)] left-0 h-[1.5px] w-4 rounded-full bg-current transition-transform duration-[320ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
                      menuOpen ? "translate-y-0 -rotate-45" : "translate-y-[3.25px] rotate-0",
                    )}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <>
          <div
            aria-hidden="true"
            data-sheet-backdrop="true"
            onClick={dismissMenuAndRestoreFocus}
            className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[4px] dark:bg-black/45 md:hidden"
          />

          <div
            ref={dialogRef}
            id="mobile-nav-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            tabIndex={-1}
            className="lg-glass-sheet fixed inset-2 z-50 flex flex-col justify-between gap-6 overflow-y-auto rounded-[24px] pb-6 md:hidden"
          >
            <div className="flex flex-col">
              <div
                className="rex-stagger-in flex h-[54px] shrink-0 items-center justify-between gap-4 border-b lg-glass-divider px-5"
                style={staggerStyle(0, "0.28s")}
              >
                <Link
                  href="/"
                  aria-label={BRAND.homeLabel}
                  onClick={closeMenu}
                  className="inline-flex min-h-[44px] shrink-0 items-center rounded-full py-1"
                >
                  <DiversifiedLogo compact />
                </Link>
                <button
                  type="button"
                  onClick={dismissMenuAndRestoreFocus}
                  aria-label="Dismiss menu"
                  className="lg-btn-icon h-9 w-9 shrink-0 text-[var(--ink)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              <nav
                aria-label="Mobile sections"
                className="rex-stagger-in flex flex-col px-5 pt-2"
                style={staggerStyle(1, "0.32s")}
              >
                {mobileLinks.map((item) => {
                  const active = isNavLinkActive(item.href, pathname, explicitLocation);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={closeMenu}
                      className={cn(
                        "group flex items-center justify-between border-b lg-glass-divider py-3.5 font-display text-[22px] font-medium leading-[1.3] tracking-[-0.025em] transition-colors duration-150 hover:text-[var(--ink)] focus-visible:text-[var(--ink)]",
                        active ? "text-[var(--ink)]" : "text-[var(--rex-ink-2)]",
                      )}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <span>{item.label}</span>
                        {active ? (
                          <span className="lg-glass-pill inline-flex items-center px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink)]">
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
                className="rex-stagger-in mt-4 flex items-center justify-between gap-3 px-5"
                style={staggerStyle(2, "0.34s")}
                role="group"
                aria-label={ACCOUNT_MENU.appearance}
              >
                <span className="text-[13.5px] font-medium text-[var(--muted)]">
                  {ACCOUNT_MENU.appearance}
                </span>
                <div className="lg-glass-segment inline-grid grid-cols-2 gap-0.5 rounded-full p-0.5">
                  <button
                    type="button"
                    aria-pressed={theme === "light"}
                    onClick={() => setTheme("light")}
                    className={cn(
                      "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors duration-150",
                      theme === "light"
                        ? "lg-glass-segment-active text-[var(--ink)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                    )}
                  >
                    <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{ACCOUNT_MENU.light}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === "dark"}
                    onClick={() => setTheme("dark")}
                    className={cn(
                      "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors duration-150",
                      theme === "dark"
                        ? "lg-glass-segment-active text-[var(--ink)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                    )}
                  >
                    <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{ACCOUNT_MENU.dark}</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              className="rex-stagger-in flex flex-col gap-3 px-5 pt-2"
              style={staggerStyle(3, "0.36s")}
              onClickCapture={handleSheetCtaClick}
            >
              <Link
                href={JOURNEY_HREF}
                className="lg-btn-ink h-[46px] w-full gap-2 px-5 text-[15px] font-medium leading-none tracking-[-0.006em]"
              >
                <DiversifiedBarsIcon size={16} />
                <span>Start Learning</span>
              </Link>
              {!hideSignInLink ? (
                <AuthNavControl variant="mobile" returnTo={JOURNEY_HREF} />
              ) : null}
              <p className="pt-1 text-[13px] leading-[1.45] text-[var(--muted)]">
                7 structured finance courses built on Prof. Aswath Damodaran&apos;s public
                curriculum.
              </p>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
