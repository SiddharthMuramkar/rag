"use client";

// The right-hand corner of a header: the Liquid Glass account menu when signed in (which bundles Appearance),
// or ThemeToggle + optional overflow menu + Sign in glass pill when signed out or auth is disabled.
// Preserves usePassOn so offline lesson progress syncs as soon as the learner is signed in and online.
// Zero lucide-react / tailwind-merge imports to keep the /learn/[sessionId] initial JS budget under 200 KB.

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { passOn } from "@/lib/finishLesson";
import { AccountMenuItem, type AuthMenuItem } from "./AccountMenuItem";
import { AuthNavControl, type AuthNavControlProps } from "./AuthNavControl";
import { useDiversifiedAuth } from "./authContext";

export interface AuthOrThemeSlotProps extends AuthNavControlProps {
  /** Reserved for headers that size the standalone theme orb when ThemeToggle accepts className. */
  themeButtonClassName?: string;
  /** Accessible label for the fallback overflow menu when signed out or auth is disabled. */
  overflowLabel?: string;
}

const MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function MoreHorizontalIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  );
}

/** Every signed-in page mounts this slot, so answers saved offline sync once signed in and online. */
function usePassOn(isSignedIn: boolean): void {
  useEffect(() => {
    if (!isSignedIn) return;
    const send = () => void passOn().catch(() => undefined); // the next page tries again
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [isSignedIn]);
}

function FallbackOverflowMenu({
  items,
  label,
  closeSignal = 0,
}: {
  items: AuthMenuItem[];
  label: string;
  closeSignal?: number;
}) {
  const [open, setOpen] = useState(false);
  const [seenSignal, setSeenSignal] = useState(closeSignal);
  if (closeSignal !== seenSignal) {
    setSeenSignal(closeSignal);
    if (closeSignal !== 0 && open) setOpen(false);
  }

  const [anchor, setAnchor] = useState<{ top: number; right: number }>({ top: 58, right: 12 });
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateAnchor = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    const width = Math.min(224, Math.max(160, window.innerWidth - 24));
    const naturalRight = Math.max(12, window.innerWidth - rect.right);
    // Clamp to the right gutter on narrow screens so the popover never overflows left.
    const right = window.innerWidth - naturalRight - width < 12 ? 12 : naturalRight;
    setAnchor({ top: Math.max(58, rect.bottom + 8), right });
  }, []);

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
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

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLElement>(MENU_ITEM_SELECTOR)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const handleMenuKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    const focusables = menuRef.current
      ? Array.from(menuRef.current.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR))
      : [];
    if (focusables.length === 0) return;
    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusables[(idx + 1) % focusables.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusables[(idx - 1 + focusables.length) % focusables.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      focusables[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      focusables[focusables.length - 1]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }, []);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            updateAnchor();
            setOpen(true);
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        className="account-tap-round lg-btn-icon h-8 w-8 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
      >
        <MoreHorizontalIcon className="h-4 w-4" />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed z-50" style={{ top: anchor.top, right: anchor.right }}>
              <div
                ref={menuRef}
                id={menuId}
                role="menu"
                aria-label={label}
                onKeyDown={handleMenuKeyDown}
                className="lg-glass-popover w-56 max-w-[calc(100vw-24px)] rounded-[18px] p-1.5 text-[var(--ink)]"
              >
                {items.map((item, idx) => (
                  <div key={item.id} role="none">
                    {idx > 0 && item.separatorBefore ? (
                      <div role="separator" className="my-1.5 border-t lg-glass-divider" />
                    ) : null}
                    <AccountMenuItem item={item} onClose={() => setOpen(false)} />
                  </div>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function AuthOrThemeSlot({
  variant = "studio",
  returnTo,
  className,
  themeButtonClassName,
  extraMenuItems,
  extraMenuContent,
  overflowLabel = "More navigation",
  closeSignal,
  onOpenChange,
}: AuthOrThemeSlotProps) {
  const { enabled, user } = useDiversifiedAuth();
  usePassOn(user !== null);

  if (enabled && user) {
    return (
      <AuthNavControl
        variant={variant}
        returnTo={returnTo}
        className={className}
        extraMenuItems={extraMenuItems}
        extraMenuContent={extraMenuContent}
        closeSignal={closeSignal}
        onOpenChange={onOpenChange}
      />
    );
  }

  return (
    <div className={cx("flex shrink-0 items-center gap-1.5", className)}>
      <ThemeToggle className={themeButtonClassName} />
      {extraMenuItems && extraMenuItems.length > 0 ? (
        <FallbackOverflowMenu
          items={extraMenuItems}
          label={overflowLabel}
          closeSignal={closeSignal}
        />
      ) : null}
      {enabled ? (
        <AuthNavControl
          variant={variant}
          returnTo={returnTo}
          closeSignal={closeSignal}
          onOpenChange={onOpenChange}
        />
      ) : null}
    </div>
  );
}
