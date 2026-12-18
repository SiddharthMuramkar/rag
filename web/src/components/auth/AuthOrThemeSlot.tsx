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
import { MoreHorizontal } from "lucide-react";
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
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])';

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
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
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
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeMenu]);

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
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        className="lg-btn-icon h-8 w-8 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKeyDown}
          className="lg-glass-popover absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-[18px] p-1.5"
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
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </>
            );

            return (
              <div key={item.id}>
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
                    role="menuitem"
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
      ) : null}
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
        <AuthNavControl variant={variant} returnTo={returnTo} />
      ) : null}
    </div>
  );
}
