"use client";

// Round Liquid Glass avatar button + portaled glass popover menu:
// Appearance (Light / Dark / Auto), Home, History, Unlock all lessons, and Sign out.
// Never exposes the learner's name or email; clears locally kept progress on sign-out.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import type { AuthUser } from "@/components/auth/authContext";
import { applyTheme, useTheme, type Theme } from "@/components/theme/theme";
import { THEME_STORAGE_KEY } from "@/components/theme/themeScript";
import { ACCOUNT_MENU } from "@/copy/glass/strings";
import { HISTORY_HREF } from "@/lib/curriculum/courseCatalog";
import { forgetProgress } from "@/lib/keptProgress";
import { useUnlockAllPreference } from "./useUnlockAllPreference";

export type AccountUser = Pick<AuthUser, "email" | "firstName">;

export interface AccountMenuProps {
  /** The signed-in learner, or null when sign-in is switched off (offline preview). */
  user: AccountUser | null;
  /** Sign-out server action from the auth context. "Sign out" shows only when present. */
  signOutAction?: () => Promise<void>;
  /** Incremented by a sibling header popover (e.g. mobile nav drawer) to close this menu without stealing focus. */
  closeSignal?: number;
  /** Notifies parent header chrome when this popover opens or closes so popovers never overlap. */
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

type ThemeChoice = Theme | "auto";

const FOCUSABLE_MENU_ITEM_SELECTOR = [
  "menuitem",
  "menuitemradio",
  "menuitemcheckbox",
]
  .map((role) => `[role="${role}"]:not([disabled]):not([aria-disabled="true"])`)
  .join(", ");

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function getMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

function nextMenuIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return current < 0 ? 0 : (current + 1) % count;
    case "ArrowUp":
      return current <= 0 ? count - 1 : current - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

function readThemeChoice(): ThemeChoice {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === "dark" || raw === "light" ? raw : "auto";
  } catch {
    return "auto";
  }
}

function deviceTheme(): Theme {
  try {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
  } catch {
    // matchMedia is unavailable; fall back to light.
  }
  return "light";
}

function applyThemeChoice(choice: ThemeChoice): void {
  if (choice !== "auto") {
    applyTheme(choice);
    return;
  }
  applyTheme(deviceTheme());
  try {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Storage is unavailable. The device theme still applies for this page view.
  }
}

/** First letter of the first name, else of the email; null means "show the person icon". */
export function avatarInitial(user: AccountUser | null): string | null {
  const source = user?.firstName?.trim() || user?.email?.trim() || "";
  return source ? source.charAt(0).toUpperCase() : null;
}

function SunIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function MonitorIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <line x1="8" x2="16" y1="21" y2="21" />
      <line x1="12" x2="12" y1="17" y2="21" />
    </svg>
  );
}

function UserIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function HomeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  );
}

function HistoryIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}

function LogOutIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" x2="9" y1="12" y2="12" />
    </svg>
  );
}

const THEME_OPTIONS = [
  { choice: "light", label: ACCOUNT_MENU.light, Icon: SunIcon },
  { choice: "dark", label: ACCOUNT_MENU.dark, Icon: MoonIcon },
  { choice: "auto", label: ACCOUNT_MENU.auto, Icon: MonitorIcon },
] as const satisfies ReadonlyArray<{
  choice: ThemeChoice;
  label: string;
  Icon: typeof SunIcon;
}>;

const ITEM_CLASS =
  "flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[var(--ink)] transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)] aria-disabled:cursor-default aria-disabled:opacity-55";

const SEGMENT_CLASS =
  "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-2 text-[12px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]";

function Separator() {
  return <div role="separator" className="my-1 border-t lg-glass-divider" />;
}

export function AccountMenu({
  user,
  signOutAction,
  closeSignal = 0,
  onOpenChange,
  className,
}: AccountMenuProps) {
  useTheme();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 58, right: 12 });
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>("auto");
  const unlock = useUnlockAllPreference();
  const loadUnlock = unlock.load;

  const menuId = useId();
  const unlockLabelId = useId();
  const unlockErrorId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const focusIntentRef = useRef<"first" | "last">("first");

  const updateAnchor = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    const isMobile = window.innerWidth < 768;
    setAnchor({
      top: Math.max(58, rect.bottom + 8),
      right: isMobile ? 12 : Math.max(12, window.innerWidth - rect.right),
    });
  }, []);

  const closeMenu = useCallback(
    (restoreFocus: boolean) => {
      setOpen(false);
      onOpenChange?.(false);
      if (restoreFocus) triggerRef.current?.focus();
    },
    [onOpenChange],
  );

  const openMenu = (intent: "first" | "last") => {
    focusIntentRef.current = intent;
    updateAnchor();
    setThemeChoice(readThemeChoice());
    setOpen(true);
    onOpenChange?.(true);
    void loadUnlock();
  };

  const [prevCloseSignal, setPrevCloseSignal] = useState(closeSignal);
  if (closeSignal !== prevCloseSignal) {
    setPrevCloseSignal(closeSignal);
    if (closeSignal !== 0 && open) {
      setOpen(false);
    }
  }

  // Focus the first/last item on open; close on outside pointer or Escape anywhere.
  useEffect(() => {
    if (!open) return;
    const items = getMenuItems(menuRef.current);
    (focusIntentRef.current === "last" ? items[items.length - 1] : items[0])?.focus();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        closeMenu(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", updateAnchor);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updateAnchor);
    };
  }, [open, closeMenu, updateAnchor]);

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(event.key === "ArrowUp" ? "last" : "first");
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === "Tab") {
      closeMenu(true);
      return;
    }
    const items = getMenuItems(menuRef.current);
    const current = items.indexOf(document.activeElement as HTMLElement);
    const active = document.activeElement as HTMLElement | null;
    if (
      active?.getAttribute("role") === "menuitemradio" &&
      (event.key === "ArrowRight" || event.key === "ArrowLeft")
    ) {
      const radios = items.filter((el) => el.getAttribute("role") === "menuitemradio");
      const radioIdx = radios.indexOf(active);
      if (radioIdx !== -1 && radios.length > 0) {
        event.preventDefault();
        const nextIdx =
          event.key === "ArrowRight"
            ? (radioIdx + 1) % radios.length
            : (radioIdx - 1 + radios.length) % radios.length;
        radios[nextIdx]?.focus();
        return;
      }
    }
    const next = nextMenuIndex(event.key, current, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };

  const chooseTheme = (choice: ThemeChoice) => {
    applyThemeChoice(choice);
    setThemeChoice(choice);
  };

  const initial = avatarInitial(user);
  const unlockReady = unlock.value !== null;

  return (
    <div ref={rootRef} className={cx("relative inline-flex items-center", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ACCOUNT_MENU.label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? closeMenu(false) : openMenu("first"))}
        onKeyDown={handleTriggerKeyDown}
        className={cx(
          "account-button relative h-8 w-8 shrink-0 rounded-full text-[12.5px] font-semibold tracking-[-0.01em] after:absolute after:-inset-[6px] after:content-['']",
          "lg-btn-icon text-[var(--ink)]",
          open && "account-button-open",
        )}
      >
        {initial ? (
          <span aria-hidden="true">{initial}</span>
        ) : (
          <UserIcon className="h-4 w-4" />
        )}
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed z-50" style={{ top: anchor.top, right: anchor.right }}>
              <div
                ref={menuRef}
                id={menuId}
                role="menu"
                aria-label={ACCOUNT_MENU.label}
                onKeyDown={handleMenuKeyDown}
                className="lg-glass-popover w-[248px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[14px] p-1 text-[var(--ink)]"
              >
                <div role="group" aria-label={ACCOUNT_MENU.appearance} className="px-1.5 py-1">
                  <p
                    aria-hidden="true"
                    className="mb-1 px-1 text-[12px] font-medium text-[var(--muted)]"
                  >
                    {ACCOUNT_MENU.appearance}
                  </p>
                  <div className="lg-glass-segment grid grid-cols-3 gap-0.5 rounded-[9px] p-0.5">
                    {THEME_OPTIONS.map(({ choice, label, Icon }) => (
                      <button
                        key={choice}
                        type="button"
                        role="menuitemradio"
                        aria-checked={themeChoice === choice}
                        onClick={() => chooseTheme(choice)}
                        className={cx(
                          SEGMENT_CLASS,
                          themeChoice === choice
                            ? "lg-glass-segment-active text-[var(--ink)]"
                            : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <Separator />
                <Link
                  href="/"
                  role="menuitem"
                  className={ITEM_CLASS}
                  onClick={() => closeMenu(false)}
                >
                  <HomeIcon className="h-4 w-4 shrink-0 opacity-80" />
                  <span>{ACCOUNT_MENU.home}</span>
                </Link>
                <Link
                  href={HISTORY_HREF}
                  role="menuitem"
                  className={ITEM_CLASS}
                  onClick={() => closeMenu(false)}
                >
                  <HistoryIcon className="h-4 w-4 shrink-0 opacity-80" />
                  <span>{ACCOUNT_MENU.history}</span>
                </Link>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={unlock.value === true}
                  aria-disabled={unlockReady ? undefined : "true"}
                  aria-busy={unlock.busy || undefined}
                  aria-labelledby={unlockLabelId}
                  aria-describedby={unlock.error ? unlockErrorId : undefined}
                  onClick={() => {
                    if (unlockReady) void unlock.toggle();
                  }}
                  className={ITEM_CLASS}
                >
                  <span className="min-w-0 flex-1">
                    <span id={unlockLabelId} className="block">
                      {ACCOUNT_MENU.unlockAll}
                    </span>
                    {unlock.error ? (
                      <span
                        id={unlockErrorId}
                        role="alert"
                        className="mt-0.5 block text-[12px] font-normal text-[var(--fin-risk-ink)]"
                      >
                        {unlock.error}
                      </span>
                    ) : null}
                  </span>
                  <span
                    aria-hidden="true"
                    data-state={unlock.value === true ? "on" : "off"}
                    className={cx(
                      "relative inline-flex h-[18px] w-[30px] shrink-0 items-center rounded-full transition-colors duration-150 forced-colors:forced-color-adjust-none forced-colors:border motion-reduce:transition-none",
                      unlock.value === true
                        ? "bg-[var(--blue)] forced-colors:border-[Highlight] forced-colors:bg-[Highlight]"
                        : "bg-[color-mix(in_srgb,var(--ink)_50%,transparent)] forced-colors:border-[ButtonText] forced-colors:bg-[Canvas]",
                    )}
                  >
                    <span
                      className={cx(
                        "absolute left-[2px] h-[14px] w-[14px] rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.3)] transition-transform duration-150 forced-colors:forced-color-adjust-none forced-colors:shadow-none motion-reduce:transition-none",
                        unlock.value === true
                          ? "translate-x-[12px] bg-[var(--on-blue)] forced-colors:bg-[HighlightText]"
                          : "translate-x-0 bg-white forced-colors:bg-[ButtonText]",
                      )}
                    />
                  </span>
                </button>

                {signOutAction ? (
                  <>
                    <Separator />
                    <form action={signOutAction} onSubmit={forgetProgress} role="none">
                      <button
                        type="submit"
                        role="menuitem"
                        className={cx(ITEM_CLASS, "text-[var(--ink-2)] hover:text-[var(--ink)]")}
                      >
                        <LogOutIcon className="h-4 w-4 shrink-0 opacity-80" />
                        <span>{ACCOUNT_MENU.signOut}</span>
                      </button>
                    </form>
                  </>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
