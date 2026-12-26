"use client";

// Liquid Glass account trigger and popover menu.
// Preserves all auth/security/sync guarantees: plain <a href="/login?returnTo=..."> (never Next Link prefetch),
// sanitizeReturnTo, POST server action signOutAction with forgetProgress, and full WAI-ARIA keyboard navigation.
// Zero lucide-react / tailwind-merge imports to keep the /learn/[sessionId] initial JS budget under 200 KB.

import "./account.css";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useTheme } from "@/components/theme/theme";
import { ACCOUNT_MENU, NAV } from "@/copy/strings";
import { sanitizeReturnTo } from "@/lib/auth/config";
import { forgetProgress } from "@/lib/keptProgress";
import { AccountMenuItem, type AuthMenuItem } from "./AccountMenuItem";
import { useDiversifiedAuth, type AuthUser } from "./authContext";

export type { AuthMenuItem };

export interface AuthNavControlProps {
  /** mobile is a row inside a menu sheet. The others render the circular Liquid Glass avatar button. */
  variant?: "default" | "header" | "studio" | "mobile";
  returnTo?: string;
  className?: string;
  extraMenuItems?: AuthMenuItem[];
  extraMenuContent?: ReactNode;
  /** Increment from a sibling overlay to close this menu without a pointer event. */
  closeSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemradio"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

function nameOf(user: AuthUser): string {
  const first = user.firstName?.trim();
  const last = user.lastName?.trim();
  if (first && last) return `${first} ${last}`;
  if (first) return first;
  return user.email.split("@")[0]?.trim() || ACCOUNT_MENU.someone;
}

function initialOf(user: AuthUser): string {
  return (user.firstName?.trim() || user.email.trim() || "U")[0].toUpperCase();
}

function LogInIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <polyline points="10 17 15 12 10 7" />
      <line x1="15" x2="3" y1="12" y2="12" />
    </svg>
  );
}

function LogOutIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" x2="9" y1="12" y2="12" />
    </svg>
  );
}

function SunIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

/** Signing out via POST Server Action also clears locally kept progress on this device. */
function SignOut({
  className,
  formClassName,
  role,
}: {
  className: string;
  formClassName?: string;
  role?: "menuitem";
}) {
  const { signOutAction } = useDiversifiedAuth();
  return (
    <form
      action={signOutAction}
      onSubmit={forgetProgress}
      role={role ? "none" : undefined}
      className={formClassName}
    >
      <button type="submit" role={role} className={className}>
        <LogOutIcon className="h-3.5 w-3.5 shrink-0" />
        <span>{ACCOUNT_MENU.signOut}</span>
      </button>
    </form>
  );
}

function AppearanceSwitch() {
  const [theme, setTheme] = useTheme();
  return (
    <div className="px-2 py-1" role="group" aria-label={ACCOUNT_MENU.appearance}>
      <p className="mb-1 px-0.5 text-[11px] font-medium text-[var(--muted)]">
        {ACCOUNT_MENU.appearance}
      </p>
      <div className="account-light lg-glass-segment grid grid-cols-2 gap-0.5 rounded-[10px] p-0.5">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={theme === "light"}
          onClick={() => setTheme("light")}
          className={cx(
            "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
            theme === "light"
              ? "lg-glass-segment-active text-[var(--ink)]"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]",
          )}
        >
          <SunIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{ACCOUNT_MENU.light}</span>
        </button>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={theme === "dark"}
          onClick={() => setTheme("dark")}
          className={cx(
            "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
            theme === "dark"
              ? "lg-glass-segment-active text-[var(--ink)]"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]",
          )}
        >
          <MoonIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{ACCOUNT_MENU.dark}</span>
        </button>
      </div>
    </div>
  );
}

type MenuProps = Pick<
  AuthNavControlProps,
  "variant" | "className" | "extraMenuItems" | "extraMenuContent" | "closeSignal" | "onOpenChange"
> & { user: AuthUser };

function AccountPopover({
  user,
  variant,
  className,
  extraMenuItems = [],
  extraMenuContent,
  closeSignal = 0,
  onOpenChange,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const [seenSignal, setSeenSignal] = useState(closeSignal);
  if (closeSignal !== seenSignal) {
    setSeenSignal(closeSignal);
    if (closeSignal !== 0 && open) setOpen(false);
  }

  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusIntentRef = useRef<"first" | "last">("first");

  const openMenu = useCallback(
    (intent: "first" | "last") => {
      focusIntentRef.current = intent;
      setOpen(true);
      onOpenChange?.(true);
    },
    [onOpenChange],
  );

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      setOpen(false);
      onOpenChange?.(false);
      if (restoreFocus) triggerRef.current?.focus();
    },
    [onOpenChange],
  );

  useEffect(() => {
    if (!open) return;
    const items = getFocusableMenuItems(menuRef.current);
    const target = focusIntentRef.current === "last" ? items[items.length - 1] : items[0];
    target?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        closeMenu(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeMenu(true);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeMenu]);

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu("first");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu("last");
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeMenu(true);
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
      closeMenu(false);
      return;
    }

    const items = getFocusableMenuItems(menuRef.current);
    if (items.length === 0) return;

    const active = document.activeElement as HTMLElement | null;
    if (
      active?.getAttribute("role") === "menuitemradio" &&
      (event.key === "ArrowRight" || event.key === "ArrowLeft")
    ) {
      const radios = items.filter((el) => el.getAttribute("role") === "menuitemradio");
      const radioIndex = radios.indexOf(active);
      if (radioIndex !== -1 && radios.length > 0) {
        event.preventDefault();
        const nextIndex =
          event.key === "ArrowRight"
            ? (radioIndex + 1) % radios.length
            : (radioIndex - 1 + radios.length) % radios.length;
        radios[nextIndex]?.focus();
        return;
      }
    }

    const currentIndex = items.indexOf(active as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
      items[prevIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const isHeaderTrigger = variant === "header";
  const hasExtraItems = extraMenuItems.length > 0;

  return (
    <div ref={rootRef} className={cx("account relative inline-flex items-center", className)}>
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
          "account-button shrink-0 rounded-full font-semibold tracking-[-0.01em]",
          isHeaderTrigger
            ? "account-button-md h-8 w-8 text-[12.5px]"
            : "account-button-sm h-[30px] w-[30px] text-[12px]",
          "lg-btn-icon text-[var(--ink)]",
          open && "account-button-open",
        )}
      >
        <span aria-hidden="true">{initialOf(user)}</span>
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2">
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={ACCOUNT_MENU.label}
            onKeyDown={handleMenuKeyDown}
            className="account-menu lg-glass-popover w-[248px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[14px] p-1 text-[var(--ink)]"
          >
            {/* 1. Quiet identity header (shown only while menu is open) */}
            <div className="account-who px-2.5 py-1.5">
              <p className="truncate text-[13px] font-semibold leading-snug text-[var(--ink)]">
                {nameOf(user)}
              </p>
              <p className="mt-0.5 truncate text-[12px] leading-snug text-[var(--muted)]">
                {user.email}
              </p>
            </div>

            {/* 2. Appearance segmented control */}
            <div role="separator" className="my-1 border-t lg-glass-divider" />
            <AppearanceSwitch />

            {/* 3. Contextual items & optional custom content from host header */}
            {hasExtraItems ? (
              <>
                <div role="separator" className="my-1 border-t lg-glass-divider" />
                <div role="none" className="flex flex-col gap-0.5">
                  {extraMenuItems.map((item, idx) => (
                    <div key={item.id} role="none">
                      {idx > 0 && item.separatorBefore ? (
                        <div role="separator" className="my-1 border-t lg-glass-divider" />
                      ) : null}
                      <AccountMenuItem item={item} onClose={() => closeMenu(false)} />
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            {extraMenuContent ? (
              <>
                <div role="separator" className="my-1 border-t lg-glass-divider" />
                <div className="px-1 py-1">{extraMenuContent}</div>
              </>
            ) : null}

            {/* 4. Sign out via POST Server Action (never a prefetchable GET link) */}
            <div role="separator" className="my-1 border-t lg-glass-divider" />
            <SignOut
              role="menuitem"
              className="account-line flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--glass-tile-hover)] hover:text-[var(--ink)] focus-visible:bg-[var(--glass-tile-hover)] focus-visible:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AuthNavControl({
  variant = "default",
  returnTo,
  className,
  ...menu
}: AuthNavControlProps) {
  const { enabled, loading, user } = useDiversifiedAuth();
  const isMobile = variant === "mobile";

  if (!enabled) return null;

  if (loading) {
    return (
      <span
        aria-hidden="true"
        data-testid="account-placeholder"
        className={cx(
          "inline-block shrink-0 animate-pulse rounded-full bg-[var(--fill-soft)] motion-reduce:animate-none",
          isMobile
            ? "account-row h-[44px] w-full"
            : variant === "header"
              ? "account-button h-8 w-8"
              : "account-button h-[30px] w-[30px]",
          className,
        )}
      />
    );
  }

  if (!user) {
    const href = returnTo
      ? `/login?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`
      : "/login";
    // Plain anchor: a Next.js Link prefetch would start auth navigation before anyone asked for it.
    return (
      <a
        href={href}
        className={cx(
          "account-in lg-btn-glass font-medium text-[var(--ink-2)] hover:text-[var(--ink)]",
          isMobile
            ? "h-[44px] w-full gap-2 px-5 text-[14.5px]"
            : variant === "header"
              ? "account-tap-pill h-8 gap-1.5 px-3 text-[13px]"
              : "account-tap-pill h-8 gap-1.5 px-2.5 text-[13px] sm:px-3",
          className,
        )}
      >
        <LogInIcon
          className={cx("h-3.5 w-3.5 shrink-0", variant === "studio" && "hidden sm:block")}
        />
        <span>{NAV.signIn}</span>
      </a>
    );
  }

  if (!isMobile) {
    return <AccountPopover user={user} variant={variant} className={className} {...menu} />;
  }

  return (
    <div
      className={cx(
        "account-row lg-glass-tile flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="lg-glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center text-[12.5px] font-semibold text-[var(--ink)]"
        >
          {initialOf(user)}
        </span>
        <span className="truncate text-[13.5px] font-medium text-[var(--ink)]">
          {nameOf(user)}
        </span>
      </div>
      <SignOut
        formClassName="shrink-0"
        className="lg-btn-ghost h-8 gap-1.5 px-3 text-[12.5px] font-medium"
      />
    </div>
  );
}
