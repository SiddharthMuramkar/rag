"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Check, LogIn, LogOut, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme/theme";
import { cn } from "@/lib/cn";
import { sanitizeReturnTo } from "@/lib/auth/config";
import { useDiversifiedAuth, type AuthUser } from "./authContext";

export interface AuthMenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  href?: string;
  onSelect?: () => void;
  disabled?: boolean;
  active?: boolean;
  tone?: "default" | "danger";
  separatorBefore?: boolean;
}

export interface AuthNavControlProps {
  variant?: "default" | "header" | "studio" | "mobile";
  returnTo?: string;
  className?: string;
  extraMenuItems?: AuthMenuItem[];
  extraMenuContent?: ReactNode;
  /** Increment from a sibling overlay to close this menu (even without a pointer event). */
  closeSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemradio"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function getDisplayName(user: AuthUser): string {
  const first = user.firstName?.trim();
  const last = user.lastName?.trim();
  if (first && last) return `${first} ${last}`;
  if (first) return first;
  const localPart = user.email.split("@")[0]?.trim();
  return localPart || "Account";
}

function getInitial(user: AuthUser): string {
  const source = user.firstName?.trim() || user.email.trim();
  return (source[0] ?? "U").toUpperCase();
}

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

function isInternalAppHref(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/api/");
}

function getMenuItemClassName(item: AuthMenuItem): string {
  return cn(
    "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
    item.disabled
      ? "cursor-not-allowed opacity-45"
      : item.tone === "danger"
        ? "cursor-pointer text-[var(--fin-risk-ink)] hover:bg-[var(--fin-risk-bg)] focus-visible:bg-[var(--fin-risk-bg)]"
        : "cursor-pointer text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)]",
  );
}

export function AuthNavControl({
  variant = "default",
  returnTo,
  className,
  extraMenuItems,
  extraMenuContent,
  closeSignal = 0,
  onOpenChange,
}: AuthNavControlProps) {
  const { enabled, loading, user, signOutAction } = useDiversifiedAuth();
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const [prevCloseSignal, setPrevCloseSignal] = useState(closeSignal);
  if (closeSignal !== prevCloseSignal) {
    setPrevCloseSignal(closeSignal);
    if (closeSignal !== 0 && open) {
      setOpen(false);
    }
  }

  const menuId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      setOpen(false);
      focusIntentRef.current = null;
      onOpenChange?.(false);
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [onOpenChange],
  );

  const openMenu = useCallback(
    (intent: "first" | "last") => {
      focusIntentRef.current = intent;
      setOpen(true);
      onOpenChange?.(true);
    },
    [onOpenChange],
  );

  // Move focus into the menu when opened and wire outside-click + Escape dismissal.
  useEffect(() => {
    if (!open) return;

    const items = getFocusableMenuItems(menuRef.current);
    if (items.length > 0) {
      const target =
        focusIntentRef.current === "last" ? items[items.length - 1] : items[0];
      target?.focus();
    }
    focusIntentRef.current = null;

    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        closeMenu(false);
      }
    };

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleDocumentKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [open, closeMenu]);

  if (!enabled) {
    return null;
  }

  if (loading) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-block shrink-0 animate-pulse rounded-full bg-[var(--fill-soft)] motion-reduce:animate-none",
          variant === "mobile"
            ? "h-[44px] w-full"
            : variant === "header"
              ? "h-9 w-9"
              : "h-[30px] w-[30px]",
          className,
        )}
      />
    );
  }

  if (!user) {
    const loginHref = returnTo
      ? `/login?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`
      : "/login";

    return (
      /* Native <a> prevents Next.js Link prefetch from starting auth navigation early. */
      <a
        href={loginHref}
        className={cn(
          variant === "mobile"
            ? "lg-btn-glass h-[44px] w-full gap-2 px-5 text-[14.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
            : variant === "header"
              ? "lg-btn-glass h-9 gap-1.5 px-3.5 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
              : "lg-btn-glass h-8 gap-1.5 px-2.5 text-[13px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] sm:px-3",
          className,
        )}
      >
        <LogIn
          className={cn("h-3.5 w-3.5 shrink-0", variant === "studio" && "hidden sm:block")}
          aria-hidden="true"
        />
        <span>Sign in</span>
      </a>
    );
  }

  const displayName = getDisplayName(user);
  const initial = getInitial(user);

  if (variant === "mobile") {
    return (
      <div
        className={cn(
          "lg-glass-tile flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="lg-glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center text-[12.5px] font-semibold text-[var(--ink)]"
          >
            {initial}
          </span>
          <span className="truncate text-[13.5px] font-medium text-[var(--ink)]">
            {displayName}
          </span>
        </div>
        <form action={signOutAction} className="shrink-0">
          <button
            type="submit"
            className="lg-btn-ghost h-8 gap-1.5 px-3 text-[12.5px] font-medium"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    );
  }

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

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex =
        currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
      items[prevIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const hasExtraItems = Boolean(extraMenuItems && extraMenuItems.length > 0);
  const isHeaderTrigger = variant === "header";

  return (
    <div ref={rootRef} className={cn("relative inline-flex items-center", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu("first");
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "shrink-0 rounded-full font-semibold tracking-[-0.01em]",
          isHeaderTrigger
            ? "h-9 w-9 text-[13px]"
            : "h-[30px] w-[30px] text-[12px] after:absolute after:-inset-[3px] after:rounded-full after:content-['']",
          open ? "lg-btn-ink" : "lg-btn-icon text-[var(--ink)]",
        )}
      >
        <span aria-hidden="true">{initial}</span>
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2">
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Account menu"
            onKeyDown={handleMenuKeyDown}
            className="lg-glass-popover w-[264px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[16px] p-1.5 text-[var(--ink)]"
          >
            {/* 1. Quiet identity header (visible only when menu is opened) */}
            <div className="px-2.5 py-2">
              <p className="truncate text-[13px] font-semibold leading-snug text-[var(--ink)]">
                {displayName}
              </p>
              <p className="mt-0.5 truncate text-[12px] leading-snug text-[var(--muted)]">
                {user.email}
              </p>
            </div>

            {/* 2. Inline Appearance segmented control */}
            <div role="separator" className="my-1.5 border-t lg-glass-divider" />
            <div className="px-2 py-1.5" role="group" aria-label="Appearance">
              <p className="mb-1.5 px-0.5 text-[11px] font-medium text-[var(--muted)]">
                Appearance
              </p>
              <div className="lg-glass-segment grid grid-cols-2 gap-0.5 rounded-[10px] p-0.5">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === "light"}
                  onClick={() => setTheme("light")}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
                    theme === "light"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === "dark"}
                  onClick={() => setTheme("dark")}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
                    theme === "dark"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            {/* 3. Contextual items & optional custom content from host header */}
            {hasExtraItems ? (
              <>
                <div role="separator" className="my-1.5 border-t lg-glass-divider" />
                <div role="none" className="flex flex-col gap-0.5">
                  {extraMenuItems!.map((item, idx) => {
                    const itemBody = (
                      <>
                        {item.icon ? (
                          <span
                            aria-hidden="true"
                            className="inline-flex h-4 w-4 shrink-0 items-center justify-center opacity-80"
                          >
                            {item.icon}
                          </span>
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate leading-snug">{item.label}</span>
                          {item.description ? (
                            <span className="mt-0.5 block truncate text-[11.5px] font-normal leading-snug text-[var(--muted)]">
                              {item.description}
                            </span>
                          ) : null}
                        </span>
                        {item.active ? (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </>
                    );

                    const itemClass = getMenuItemClassName(item);

                    return (
                      <div key={item.id} role="none">
                        {idx > 0 && item.separatorBefore ? (
                          <div role="separator" className="my-1.5 border-t lg-glass-divider" />
                        ) : null}
                        {item.href && !item.disabled ? (
                          isInternalAppHref(item.href) ? (
                            <Link
                              href={item.href}
                              role="menuitem"
                              aria-current={item.active ? "page" : undefined}
                              className={itemClass}
                              onClick={() => {
                                item.onSelect?.();
                                closeMenu(false);
                              }}
                            >
                              {itemBody}
                            </Link>
                          ) : (
                            <a
                              href={item.href}
                              role="menuitem"
                              className={itemClass}
                              onClick={() => {
                                item.onSelect?.();
                                closeMenu(false);
                              }}
                            >
                              {itemBody}
                            </a>
                          )
                        ) : (
                          <button
                            type="button"
                            role={
                              typeof item.active === "boolean" ? "menuitemcheckbox" : "menuitem"
                            }
                            disabled={item.disabled}
                            aria-checked={
                              typeof item.active === "boolean" ? item.active : undefined
                            }
                            className={itemClass}
                            onClick={() => {
                              if (item.disabled) return;
                              closeMenu(false);
                              item.onSelect?.();
                            }}
                          >
                            {itemBody}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}

            {extraMenuContent ? (
              <>
                <div role="separator" className="my-1.5 border-t lg-glass-divider" />
                <div className="px-1 py-1">{extraMenuContent}</div>
              </>
            ) : null}

            {/* 4. Sign out via POST Server Action (never a prefetchable GET link) */}
            <div role="separator" className="my-1.5 border-t lg-glass-divider" />
            <form action={signOutAction} role="none">
              <button
                type="submit"
                role="menuitem"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--glass-tile-hover)] hover:text-[var(--ink)] focus-visible:bg-[var(--glass-tile-hover)] focus-visible:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
