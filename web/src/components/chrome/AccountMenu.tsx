"use client";

// Round avatar button + glass popover menu: Appearance (Light/Dark/Auto),
// Home, History, Unlock all lessons, Sign out. Never shows the learner's name or email.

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
import { Check, History, Home, LogOut, Monitor, Moon, Sun, User } from "lucide-react";
import type { AuthUser } from "@/components/auth/authContext";
import { useTheme } from "@/components/theme/theme";
import { ACCOUNT_MENU } from "@/copy/strings";
import { cn } from "@/lib/cn";
import { getMenuItems, nextMenuIndex } from "./menuFocus";
import { applyThemeChoice, readThemeChoice, type ThemeChoice } from "./themeChoice";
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

/** First letter of the first name, else of the email; null means "show the person icon". */
export function avatarInitial(user: AccountUser | null): string | null {
  const source = user?.firstName?.trim() || user?.email?.trim() || "";
  return source ? source.charAt(0).toUpperCase() : null;
}

const THEME_OPTIONS = [
  { choice: "light", label: ACCOUNT_MENU.light, Icon: Sun },
  { choice: "dark", label: ACCOUNT_MENU.dark, Icon: Moon },
  { choice: "auto", label: ACCOUNT_MENU.auto, Icon: Monitor },
] as const satisfies ReadonlyArray<{ choice: ThemeChoice; label: string; Icon: typeof Sun }>;

const ITEM_CLASS =
  "flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] font-medium text-[var(--ink)] transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)] aria-disabled:cursor-default aria-disabled:opacity-55";

const SEGMENT_CLASS =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12.5px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]";

function Separator() {
  return <div role="separator" className="my-1.5 border-t lg-glass-divider" />;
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
    const onKeyDown = (event: KeyboardEvent) => {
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
    <div ref={rootRef} className={cn("relative inline-flex items-center", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ACCOUNT_MENU.label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? closeMenu(false) : openMenu("first"))}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "relative h-9 w-9 shrink-0 rounded-full text-[13.5px] font-semibold tracking-[-0.01em] after:absolute after:-inset-y-[6px] after:-inset-x-[5px] after:content-['']",
          open ? "lg-btn-ink" : "lg-btn-icon text-[var(--ink)]",
        )}
      >
        {initial ? (
          <span aria-hidden="true">{initial}</span>
        ) : (
          <User className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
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
                className="lg-glass-popover w-[256px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[16px] p-1.5 text-[var(--ink)]"
              >
                <div role="group" aria-label={ACCOUNT_MENU.appearance} className="px-1.5 py-1.5">
                  <p aria-hidden="true" className="mb-1.5 px-1 text-[12px] font-medium text-[var(--muted)]">
                    {ACCOUNT_MENU.appearance}
                  </p>
                  <div className="lg-glass-segment grid grid-cols-3 gap-0.5 rounded-[10px] p-0.5">
                    {THEME_OPTIONS.map(({ choice, label, Icon }) => (
                      <button
                        key={choice}
                        type="button"
                        role="menuitemradio"
                        aria-checked={themeChoice === choice}
                        onClick={() => chooseTheme(choice)}
                        className={cn(
                          SEGMENT_CLASS,
                          themeChoice === choice
                            ? "lg-glass-segment-active text-[var(--ink)]"
                            : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                  <Home className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                  <span>{ACCOUNT_MENU.home}</span>
                </Link>
                <Link
                  href="/history"
                  role="menuitem"
                  className={ITEM_CLASS}
                  onClick={() => closeMenu(false)}
                >
                  <History className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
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
                  <Check
                    aria-hidden="true"
                    className={cn(
                      "h-4 w-4 shrink-0 text-[var(--blue)]",
                      unlock.value === true ? "opacity-100" : "opacity-0",
                    )}
                  />
                </button>

                {signOutAction ? (
                  <>
                    <Separator />
                    <form action={signOutAction} role="none">
                      <button
                        type="submit"
                        role="menuitem"
                        className={cn(ITEM_CLASS, "text-[var(--ink-2)] hover:text-[var(--ink)]")}
                      >
                        <LogOut className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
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
