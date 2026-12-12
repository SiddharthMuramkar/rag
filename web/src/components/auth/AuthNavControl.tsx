"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { AlertCircle, Check, Loader2, LogIn, LogOut, Moon, Sun, Trash2 } from "lucide-react";
import { IosBottomSheet } from "@/components/studio/IosBottomSheet";
import { useTheme } from "@/components/theme/theme";
import { cn } from "@/components/workspace/cn";
import { sanitizeReturnTo } from "@/lib/auth/config";
import { signOutCourseProgress } from "@/lib/curriculum/progressSignOut";
import { useIosBridge } from "@/lib/ios/useIosBridge";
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
  onNavigate?: (url: string) => void;
}

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemradio"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function defaultNavigate(url: string) {
  window.location.assign(url);
}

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

function getMenuItemClassName(item: AuthMenuItem, compactSheet: boolean): string {
  return cn(
    "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none",
    compactSheet ? "min-h-[44px] py-2.5 text-[14px]" : "py-2",
    item.disabled
      ? "cursor-not-allowed opacity-45"
      : item.tone === "danger"
        ? "cursor-pointer text-[var(--fin-risk-ink)] hover:bg-[var(--fin-risk-bg)] focus-visible:bg-[var(--fin-risk-bg)]"
        : "cursor-pointer text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)]",
  );
}

function useCompactViewport(): boolean {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setCompact(media.matches);
    sync();
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", sync);
      return () => media.removeEventListener("change", sync);
    }
    media.addListener(sync);
    return () => media.removeListener(sync);
  }, []);

  return compact;
}

export function AuthNavControl({
  variant = "default",
  returnTo,
  className,
  extraMenuItems,
  extraMenuContent,
  onNavigate = defaultNavigate,
}: AuthNavControlProps) {
  const { enabled, loading, user, signOutAction } = useDiversifiedAuth();
  const { isNative, bridge } = useIosBridge();
  const isCompactViewport = useCompactViewport();
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);

  // 2-step permanent account deletion dialog state (App Store Guideline 5.1.1(v)).
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"warn" | "confirm">("warn");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const menuId = useId();
  const deleteDialogId = useId();
  const deleteInputId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    focusIntentRef.current = null;
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openDeleteDialog = useCallback(() => {
    closeMenu(false);
    setDeleteStep("warn");
    setDeleteConfirmText("");
    setDeleteError(null);
    setDeleteDialogOpen(true);
  }, [closeMenu]);

  const closeDeleteDialog = useCallback(() => {
    if (isDeletingAccount) return;
    setDeleteDialogOpen(false);
    setDeleteStep("warn");
    setDeleteConfirmText("");
    setDeleteError(null);
  }, [isDeletingAccount]);

  // Move focus into the menu when opened and wire outside-click + Escape dismissal on desktop.
  useEffect(() => {
    if (!open) return;

    const items = getFocusableMenuItems(menuRef.current);
    if (items.length > 0) {
      const target =
        focusIntentRef.current === "last" ? items[items.length - 1] : items[0];
      target?.focus();
    }
    focusIntentRef.current = null;

    if (isCompactViewport) {
      return;
    }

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
  }, [open, closeMenu, isCompactViewport]);

  // Allow Escape to dismiss desktop delete confirmation dialog.
  useEffect(() => {
    if (!deleteDialogOpen || isCompactViewport) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeletingAccount) {
        event.preventDefault();
        closeDeleteDialog();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [deleteDialogOpen, isCompactViewport, isDeletingAccount, closeDeleteDialog]);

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
              : "lg-btn-glass h-8 gap-1.5 px-3 text-[13px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]",
          className,
        )}
      >
        <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Sign in</span>
      </a>
    );
  }

  const displayName = getDisplayName(user);
  const initial = getInitial(user);

  const handleSignOutSubmit = (event: FormEvent<HTMLFormElement>) => {
    signOutCourseProgress(user.id);
    if (!isNative) return;
    // In native WKWebView, use JSON POST /api/auth/sign-out + bridge.auth.signOut()
    // instead of navigating out to an external WorkOS logout domain.
    event.preventDefault();
    closeMenu(false);
    void (async () => {
      try {
        await fetch("/api/auth/sign-out", {
          method: "POST",
          credentials: "same-origin",
        });
      } catch {
        // Proceed with local native sign-out even if network is unreachable.
      }
      await bridge.auth.signOut();
      onNavigate("/");
    })();
  };

  const performAccountDeletion = async () => {
    if (isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      return;
    }
    setIsDeletingAccount(true);
    setDeleteError(null);

    const requestDelete = async (appleAuthorizationCode?: string) =>
      fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          confirm: "DELETE",
          ...(appleAuthorizationCode ? { appleAuthorizationCode } : {}),
        }),
      });

    try {
      let response = await requestDelete();
      let payload: { ok?: boolean; code?: string; message?: string } = {};
      try {
        payload = (await response.json()) as { ok?: boolean; code?: string; message?: string };
      } catch {
        payload = {};
      }

      if (response.status === 409 && payload.code === "apple_reauth_required") {
        if (isNative) {
          const reauth = await bridge.auth.requestAppleReauth();
          const code = reauth.ok ? reauth.data.authorizationCode : undefined;
          if (code) {
            response = await requestDelete(code);
            try {
              payload = (await response.json()) as {
                ok?: boolean;
                code?: string;
                message?: string;
              };
            } catch {
              payload = {};
            }
          } else {
            setDeleteError(
              "Please confirm with Apple to revoke your Sign in with Apple connection and delete your account.",
            );
            return;
          }
        } else {
          setDeleteError(
            payload.message ||
              "Please sign in again with Apple to confirm revoking your Sign in with Apple connection.",
          );
          return;
        }
      }

      if (!response.ok || !payload.ok) {
        setDeleteError(
          payload.message || "We couldn’t delete your account right now. Please try again.",
        );
        return;
      }

      signOutCourseProgress(user.id);
      try {
        window.localStorage.removeItem("diversified-progress-v1");
        window.localStorage.removeItem("diversified-progress-v2");
      } catch {
        // Ignore storage restrictions.
      }
      if (isNative) {
        await bridge.auth.deleteAccount({ confirm: "DELETE" });
      }
      setDeleteDialogOpen(false);
      onNavigate("/");
    } catch {
      setDeleteError("Network error while deleting your account. Please try again.");
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const deleteConfirmationBody = (
    <div className="flex flex-col gap-4">
      {deleteStep === "warn" ? (
        <>
          <p className="text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
            Permanently deleting your account erases your profile, all 7-course progress, mastery
            exam records, and saved notification settings. This cannot be undone.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={closeDeleteDialog}
              className="lg-btn-glass min-h-[44px] px-4 text-[13.5px] font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => setDeleteStep("confirm")}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-[var(--fin-risk)] px-4 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              Continue to delete
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
            Type <strong className="font-semibold text-[var(--ink)]">DELETE</strong> below to
            permanently erase your Diversified account and all saved course progress.
          </p>

          <div>
            <label
              htmlFor={deleteInputId}
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--ink)]"
            >
              Type DELETE to confirm
            </label>
            <input
              id={deleteInputId}
              type="text"
              value={deleteConfirmText}
              onChange={(event) => {
                setDeleteConfirmText(event.target.value);
                if (deleteError) setDeleteError(null);
              }}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              placeholder="DELETE"
              disabled={isDeletingAccount}
              className="h-[46px] w-full rounded-[12px] border border-[var(--line)] bg-[var(--pane)] px-3.5 text-[16px] font-mono uppercase tracking-[0.06em] text-[var(--ink)] focus:border-[var(--fin-risk)] focus:outline-none"
            />
          </div>

          {deleteError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-3.5 py-2.5 text-[13px] leading-[1.45] text-[var(--fin-risk-ink)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{deleteError}</span>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={closeDeleteDialog}
              disabled={isDeletingAccount}
              className="lg-btn-glass min-h-[44px] px-4 text-[13.5px] font-medium text-[var(--ink)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void performAccountDeletion()}
              disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== "DELETE"}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--fin-risk)] px-4 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isDeletingAccount ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Deleting account…</span>
                </>
              ) : (
                <span>Permanently delete account</span>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );

  const deleteDialogNode = deleteDialogOpen ? (
    isCompactViewport ? (
      <IosBottomSheet
        open={deleteDialogOpen}
        onClose={closeDeleteDialog}
        id={deleteDialogId}
        title="Delete account"
        subtitle={user.email}
        role="alertdialog"
        detents={["medium", "large"]}
        initialDetent="medium"
      >
        {deleteConfirmationBody}
      </IosBottomSheet>
    ) : (
      <div
        className="lg-scrim fixed inset-0 z-[70] flex items-center justify-center p-4"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) closeDeleteDialog();
        }}
      >
        <div
          id={deleteDialogId}
          role="alertdialog"
          aria-modal="true"
          aria-label="Delete account"
          className="lg-glass-sheet w-full max-w-[400px] rounded-[22px] p-6 text-[var(--ink)] shadow-xl"
        >
          <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Delete account
          </h2>
          <p className="mt-1 truncate text-[12.5px] text-[var(--muted)]">{user.email}</p>
          <div className="mt-4">{deleteConfirmationBody}</div>
        </div>
      </div>
    )
  ) : null;

  if (variant === "mobile") {
    return (
      <>
        <div
          className={cn(
            "lg-glass-tile flex flex-col gap-2 rounded-[14px] px-3.5 py-2.5",
            className,
          )}
        >
          <div className="flex items-center justify-between gap-3">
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
            <form action={signOutAction} onSubmit={handleSignOutSubmit} className="shrink-0">
              <button
                type="submit"
                className="lg-btn-ghost min-h-[44px] gap-1.5 px-3 text-[12.5px] font-medium"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </form>
          </div>
          <div className="border-t lg-glass-divider pt-1">
            <button
              type="button"
              onClick={openDeleteDialog}
              className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-[10px] px-2 text-left text-[12.5px] font-medium text-[var(--fin-risk-ink)] transition-colors hover:bg-[var(--fin-risk-bg)]"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Delete account</span>
            </button>
          </div>
        </div>
        {deleteDialogNode}
      </>
    );
  }

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusIntentRef.current = "first";
      setOpen(true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusIntentRef.current = "last";
      setOpen(true);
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

  const menuSections = (
    <>
      {!isCompactViewport ? (
        <>
          {/* 1. Quiet identity header (visible only when desktop popover is opened) */}
          <div className="px-2.5 py-2">
            <p className="truncate text-[13px] font-semibold leading-snug text-[var(--ink)]">
              {displayName}
            </p>
            <p className="mt-0.5 truncate text-[12px] leading-snug text-[var(--muted)]">
              {user.email}
            </p>
          </div>
          <div role="separator" className="my-1.5 border-t lg-glass-divider" />
        </>
      ) : null}

      {/* 2. Inline Appearance segmented control */}
      <div className="px-2 py-1.5" role="group" aria-label="Appearance">
        <p className="mb-1.5 px-0.5 text-[11px] font-medium text-[var(--muted)]">Appearance</p>
        <div className="lg-glass-segment grid grid-cols-2 gap-0.5 rounded-[10px] p-0.5">
          <button
            type="button"
            role="menuitemradio"
            aria-checked={theme === "light"}
            onClick={() => setTheme("light")}
            className={cn(
              "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)]/35",
              isCompactViewport ? "min-h-[44px]" : "h-7",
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
              "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)]/35",
              isCompactViewport ? "min-h-[44px]" : "h-7",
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

              const itemClass = getMenuItemClassName(item, isCompactViewport);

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

      {/* 4. Permanent Account Deletion & Sign out (Sign out stays last for keyboard End navigation) */}
      <div role="separator" className="my-1.5 border-t lg-glass-divider" />
      <button
        type="button"
        role="menuitem"
        onClick={openDeleteDialog}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] font-medium text-[var(--fin-risk-ink)] transition-colors duration-150 hover:bg-[var(--fin-risk-bg)] focus-visible:bg-[var(--fin-risk-bg)] focus-visible:outline-none",
          isCompactViewport ? "min-h-[44px] py-2.5 text-[14px]" : "py-2",
        )}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Delete account</span>
      </button>
      <form action={signOutAction} onSubmit={handleSignOutSubmit} role="none">
        <button
          type="submit"
          role="menuitem"
          className={cn(
            "flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--glass-tile-hover)] hover:text-[var(--ink)] focus-visible:bg-[var(--glass-tile-hover)] focus-visible:text-[var(--ink)] focus-visible:outline-none",
            isCompactViewport ? "min-h-[44px] py-2.5 text-[14px]" : "py-2",
          )}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </form>
    </>
  );

  return (
    <div ref={rootRef} className={cn("relative inline-flex items-center", className)}>
      {/* Preserves 30px (studio/journey) & 36px (marketing) visual avatar box while expanding coarse touch hit to 44x44px via ::after */}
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
            focusIntentRef.current = "first";
            setOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "relative shrink-0 rounded-full font-semibold tracking-[-0.01em]",
          isHeaderTrigger
            ? "h-9 w-9 text-[13px] after:absolute after:-inset-[4px] after:rounded-full after:content-['']"
            : "h-[30px] w-[30px] text-[12px] after:absolute after:-inset-[7px] after:rounded-full after:content-['']",
          open ? "lg-btn-ink" : "lg-btn-icon text-[var(--ink)]",
        )}
      >
        <span aria-hidden="true">{initial}</span>
      </button>

      {open ? (
        isCompactViewport ? (
          <IosBottomSheet
            open={open}
            onClose={() => closeMenu(true)}
            title={displayName}
            subtitle={user.email}
            id={menuId}
            detents={["medium", "large"]}
            initialDetent="medium"
          >
            <div
              ref={menuRef}
              role="menu"
              aria-label="Account menu"
              onKeyDown={handleMenuKeyDown}
            >
              {menuSections}
            </div>
          </IosBottomSheet>
        ) : (
          <div className="absolute right-0 top-full z-50 mt-2">
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label="Account menu"
              onKeyDown={handleMenuKeyDown}
              className="lg-glass-popover max-h-[calc(var(--vvh,100dvh)-5rem)] w-[264px] max-w-[calc(100vw-24px)] origin-top-right overflow-y-auto overscroll-contain rounded-[16px] p-1.5 text-[var(--ink)]"
            >
              {menuSections}
            </div>
          </div>
        )
      ) : null}

      {deleteDialogNode}
    </div>
  );
}
