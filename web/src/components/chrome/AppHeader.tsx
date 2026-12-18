"use client";

// The one quiet glass header: a single 52px sticky row.
//   public -> logo (home) + desktop nav (Home, Lessons, How it works) +
//             Sign in (or Continue learning + avatar menu when signed in) +
//             compact mobile menu button (<md)
//   app    -> logo (home) + Lessons / Progress + avatar menu
//   lesson -> "‹ Lessons" + lesson title (ellipsis) + step slot + avatar menu
// Never shows the learner's name or email, dev links, or a theme toggle.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Menu, X } from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { BRAND, NAV } from "@/copy/strings";
import { cn } from "@/lib/cn";
import { AccountMenu } from "./AccountMenu";

export type AppHeaderActive = "lessons" | "progress";
export type PublicHeaderActive = "home" | "lessons";

export type AppHeaderProps =
  | { variant: "public"; active?: PublicHeaderActive | null; hideSignIn?: boolean }
  | { variant: "app"; active?: AppHeaderActive | null }
  | { variant: "lesson"; lessonTitle: string; stepSlot?: ReactNode; backHref?: string };

export const SIGN_IN_HREF = "/login?returnTo=%2Flearn";

const BAR_CLASS = "lg-glass-bar sticky top-0 z-40 h-[52px] w-full";
const ROW_CLASS = "mx-auto flex h-full max-w-[1200px] items-center gap-2 px-3 sm:gap-3 sm:px-6";
const PILL_LINK_CLASS =
  "relative inline-flex h-9 items-center rounded-full px-3 text-[14px] font-medium whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

function SignInLink({ className }: { className?: string }) {
  return (
    /* Native <a>: a Next.js Link prefetch must never start the sign-in flow early. */
    <a
      href={SIGN_IN_HREF}
      className={cn(
        "lg-btn-glass relative inline-flex h-9 items-center px-3.5 text-[14px] font-medium whitespace-nowrap text-[var(--ink)] sm:px-4 after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-['']",
        className,
      )}
    >
      {NAV.signIn}
    </a>
  );
}

function ContinueLearningLink() {
  return (
    <Link
      href="/learn"
      aria-label={NAV.continueLearning}
      className="lg-btn-primary relative inline-flex h-9 items-center rounded-full px-3 text-[13.5px] font-medium whitespace-nowrap sm:px-3.5 after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-['']"
    >
      <span className="hidden min-[375px]:inline">{NAV.continueLearning}</span>
      <span className="min-[375px]:hidden">{NAV.continueShort}</span>
    </Link>
  );
}

/**
 * Right-hand account control for app & lesson headers (and minimal hideSignIn headers).
 * Signed in -> avatar menu. Sign-in switched off -> avatar menu without "Sign out" on app pages,
 * "Sign in" on public pages. Still checking -> a quiet placeholder of the same size.
 */
function AccountSlot({ publicPage, hideSignIn = false }: { publicPage: boolean; hideSignIn?: boolean }) {
  const { enabled, loading, user, signOutAction } = useDiversifiedAuth();
  if (user) return <AccountMenu user={user} signOutAction={signOutAction} />;
  if (hideSignIn) return null;
  if (enabled && loading) {
    return (
      <span
        aria-hidden="true"
        data-testid="account-placeholder"
        className="inline-block h-9 w-9 shrink-0 animate-pulse rounded-full bg-[var(--fill-soft)] motion-reduce:animate-none"
      />
    );
  }
  if (enabled || publicPage) return <SignInLink />;
  return <AccountMenu user={null} />;
}

function LogoLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label={BRAND.homeLabel}
      className="inline-flex h-11 shrink-0 items-center rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
    >
      <DiversifiedLogo compact />
    </Link>
  );
}

function NavLink({ href, label, current }: { href: string; label: string; current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        PILL_LINK_CLASS,
        current
          ? "bg-[var(--fill-soft)] text-[var(--ink)]"
          : "text-[var(--ink-2)] hover:text-[var(--ink)]",
      )}
    >
      {label}
    </Link>
  );
}

function PublicHeader({
  active = null,
  hideSignIn = false,
}: {
  active?: PublicHeaderActive | null;
  hideSignIn?: boolean;
}) {
  const { enabled, loading, user, signOutAction } = useDiversifiedAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountCloseSignal, setAccountCloseSignal] = useState(0);
  const mobileNavId = useId();
  const headerRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setMenuOpen(false);
    if (restoreFocus) menuBtnRef.current?.focus();
  }, []);

  const toggleMobileMenu = () => {
    setMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        setAccountCloseSignal((s) => s + 1);
      }
      return next;
    });
  };

  const handleAccountOpenChange = useCallback((accountOpen: boolean) => {
    if (accountOpen) {
      setMenuOpen(false);
    }
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    mobileNavRef.current?.querySelector<HTMLElement>("a[href]")?.focus();
    const isInsideHeaderOrNav = (node: Node | null) =>
      Boolean(
        node &&
          (headerRef.current?.contains(node) || mobileNavRef.current?.contains(node)),
      );
    const onPointerDown = (event: PointerEvent) => {
      if (!isInsideHeaderOrNav(event.target as Node | null)) {
        closeMenu(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!isInsideHeaderOrNav(event.target as Node | null)) {
        closeMenu(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [menuOpen, closeMenu]);

  if (hideSignIn) {
    return (
      <header className={BAR_CLASS} data-variant="public">
        <div className={ROW_CLASS}>
          <LogoLink href="/" />
          <div className="ml-auto flex items-center">
            <AccountSlot publicPage hideSignIn />
          </div>
        </div>
      </header>
    );
  }

  const howItWorksHref = active === "home" ? "#how-it-works" : "/#how-it-works";
  const showPlaceholder = !user && enabled && loading;

  return (
    <header ref={headerRef} className={BAR_CLASS} data-variant="public">
      <div className={ROW_CLASS}>
        <LogoLink href="/" />

        <nav
          aria-label={NAV.mainLabel}
          className="ml-4 hidden items-center gap-1 md:flex"
        >
          <NavLink href="/" label={NAV.home} current={active === "home"} />
          <NavLink href="/lessons" label={NAV.lessons} current={active === "lessons"} />
          <a
            href={howItWorksHref}
            className={cn(PILL_LINK_CLASS, "text-[var(--ink-2)] hover:text-[var(--ink)]")}
          >
            {NAV.howItWorks}
          </a>
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          {user ? (
            <>
              <ContinueLearningLink />
              <AccountMenu
                user={user}
                signOutAction={signOutAction}
                closeSignal={accountCloseSignal}
                onOpenChange={handleAccountOpenChange}
              />
            </>
          ) : showPlaceholder ? (
            <span
              aria-hidden="true"
              data-testid="account-placeholder"
              className="inline-block h-9 w-[76px] shrink-0 animate-pulse rounded-full bg-[var(--fill-soft)] motion-reduce:animate-none"
            />
          ) : (
            <SignInLink />
          )}

          <button
            ref={menuBtnRef}
            type="button"
            aria-label={menuOpen ? NAV.menuClose : NAV.menuOpen}
            aria-expanded={menuOpen}
            aria-controls={mobileNavId}
            onClick={toggleMobileMenu}
            className={cn(
              "relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full md:hidden after:absolute after:-inset-y-[6px] after:-inset-x-[5px] after:content-['']",
              menuOpen ? "lg-btn-ink" : "lg-btn-icon text-[var(--ink)]",
            )}
          >
            {menuOpen ? (
              <X className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Menu className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              id={mobileNavId}
              className="fixed inset-x-3 top-[58px] z-50 md:hidden"
            >
              <nav
                ref={mobileNavRef}
                aria-label={NAV.menuLabel}
                className="lg-glass-popover flex flex-col gap-1 rounded-[16px] p-2 text-[var(--ink)]"
              >
                <Link
                  href="/"
                  aria-current={active === "home" ? "page" : undefined}
                  onClick={() => closeMenu(false)}
                  className={cn(
                    "flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] font-medium transition-colors",
                    active === "home"
                      ? "bg-[var(--fill-soft)] text-[var(--ink)]"
                      : "text-[var(--ink-2)] hover:bg-[var(--glass-tile-hover)] hover:text-[var(--ink)]",
                  )}
                >
                  {NAV.home}
                </Link>
                <Link
                  href="/lessons"
                  aria-current={active === "lessons" ? "page" : undefined}
                  onClick={() => closeMenu(false)}
                  className={cn(
                    "flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] font-medium transition-colors",
                    active === "lessons"
                      ? "bg-[var(--fill-soft)] text-[var(--ink)]"
                      : "text-[var(--ink-2)] hover:bg-[var(--glass-tile-hover)] hover:text-[var(--ink)]",
                  )}
                >
                  {NAV.lessons}
                </Link>
                <a
                  href={howItWorksHref}
                  onClick={() => closeMenu(false)}
                  className="flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] font-medium text-[var(--ink-2)] transition-colors hover:bg-[var(--glass-tile-hover)] hover:text-[var(--ink)]"
                >
                  {NAV.howItWorks}
                </a>
              </nav>
            </div>,
            document.body,
          )
        : null}
    </header>
  );
}

export function AppHeader(props: AppHeaderProps) {
  if (props.variant === "lesson") {
    return (
      <header className={BAR_CLASS} data-variant="lesson">
        <div className={ROW_CLASS}>
          <Link
            href={props.backHref ?? "/learn"}
            className={cn(PILL_LINK_CLASS, "-ml-2 shrink-0 gap-0.5 pl-1.5 text-[var(--ink-2)] hover:text-[var(--ink)]")}
          >
            <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
            <span>{NAV.backToLessons}</span>
          </Link>
          <span
            data-course-content=""
            title={props.lessonTitle}
            className="min-w-0 flex-1 truncate text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink)]"
          >
            {props.lessonTitle}
          </span>
          {props.stepSlot ? <div className="shrink-0">{props.stepSlot}</div> : null}
          <AccountSlot publicPage={false} />
        </div>
      </header>
    );
  }

  if (props.variant === "app") {
    const active = props.active ?? null;
    return (
      <header className={BAR_CLASS} data-variant="app">
        <div className={ROW_CLASS}>
          <LogoLink href="/" />
          <nav aria-label={NAV.mainLabel} className="ml-auto flex items-center gap-1">
            <NavLink href="/learn" label={NAV.lessons} current={active === "lessons"} />
            <NavLink href="/progress" label={NAV.progress} current={active === "progress"} />
          </nav>
          <AccountSlot publicPage={false} />
        </div>
      </header>
    );
  }

  return <PublicHeader active={props.active} hideSignIn={props.hideSignIn} />;
}
