"use client";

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
import { Check, MoreHorizontal } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/cn";
import {
  AuthNavControl,
  type AuthMenuItem,
  type AuthNavControlProps,
} from "./AuthNavControl";
import { useDiversifiedAuth } from "./authContext";

export interface AuthOrThemeSlotProps extends AuthNavControlProps {
  themeButtonClassName?: string;
  /** Accessible label for the fallback overflow menu when signed out or auth is disabled. */
  overflowLabel?: string;
}

const MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function isInternalAppHref(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/api/");
}

function FallbackOverflowMenu({
  items,
  label,
}: {
  items: AuthMenuItem[];
  label: string;
}) {
  const [open, setOpen] = useState(false);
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
    // If aligning to the trigger would push the menu past the left viewport
    // gutter, pin it to the right gutter instead of overflowing horizontally.
    const right =
      window.innerWidth - naturalRight - width < 12 ? 12 : naturalRight;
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
    updateAnchor();
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", updateAnchor);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updateAnchor);
    };
  }, [open, closeMenu, updateAnchor]);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLElement>(MENU_ITEM_SELECTOR);
      first?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  const handleMenuKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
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
    },
    [],
  );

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
        className="lg-btn-icon h-8 w-8 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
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
                className="lg-glass-popover w-56 max-w-[calc(100vw-24px)] rounded-[18px] p-1.5"
              >
                {items.map((item) => {
                  const itemClass = cn(
                    "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
                    item.disabled
                      ? "cursor-not-allowed opacity-45"
                      : "cursor-pointer text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)]",
                  );
                  const content = (
                    <>
                      {item.icon ? (
                        <span
                          className="flex h-4 w-4 shrink-0 items-center justify-center text-[var(--ink-2)]"
                          aria-hidden="true"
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

                  return (
                    <div key={item.id} role="none">
                      {item.separatorBefore ? (
                        <div
                          role="separator"
                          className="my-1.5 h-px bg-[var(--glass-hairline)]"
                        />
                      ) : null}
                      {item.href && !item.disabled ? (
                        isInternalAppHref(item.href) ? (
                          <Link
                            href={item.href}
                            role="menuitem"
                            aria-current={item.active ? "page" : undefined}
                            onClick={() => setOpen(false)}
                            className={itemClass}
                          >
                            {content}
                          </Link>
                        ) : (
                          <a
                            href={item.href}
                            role="menuitem"
                            onClick={() => setOpen(false)}
                            className={itemClass}
                          >
                            {content}
                          </a>
                        )
                      ) : (
                        <button
                          type="button"
                          role={
                            typeof item.active === "boolean"
                              ? "menuitemcheckbox"
                              : "menuitem"
                          }
                          aria-checked={
                            typeof item.active === "boolean" ? item.active : undefined
                          }
                          disabled={item.disabled}
                          onClick={() => {
                            if (item.disabled) return;
                            setOpen(false);
                            item.onSelect?.();
                          }}
                          className={itemClass}
                        >
                          {content}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * Renders AuthNavControl when signed in (which bundles Appearance + extraMenuItems).
 * When signed out or auth is disabled, renders a standalone ThemeToggle and, if
 * extraMenuItems are provided, an accessible overflow menu so mobile navigation stays reachable.
 */
export function AuthOrThemeSlot({
  variant = "studio",
  returnTo,
  className,
  extraMenuItems,
  extraMenuContent,
  themeButtonClassName = "h-8 w-8",
  overflowLabel = "More navigation",
  closeSignal,
  onOpenChange,
}: AuthOrThemeSlotProps) {
  const { enabled, user } = useDiversifiedAuth();
  const isSignedIn = enabled && Boolean(user);

  if (isSignedIn) {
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
    <div className={cn("flex shrink-0 items-center gap-1.5", className)}>
      <ThemeToggle className={themeButtonClassName} />
      {extraMenuItems && extraMenuItems.length > 0 ? (
        <FallbackOverflowMenu items={extraMenuItems} label={overflowLabel} />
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
