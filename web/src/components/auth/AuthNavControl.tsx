"use client";

// Who is signed in: one round button in the corner of every page. It opens the light and dark switch, any links the
// page adds, and sign out. For a visitor it's the link to sign in.

import "@/components/look/look.css";
import "./account.css";
import { LogIn, LogOut, Moon, Sun } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useTheme } from "@/components/theme/theme";
import { ACCOUNT_MENU, NAV } from "@/copy/strings";
import { sanitizeReturnTo } from "@/lib/auth/config";
import { clsx } from "clsx";
import { forgetProgress } from "@/lib/keptProgress";
import { AccountMenuItem, type AuthMenuItem } from "./AccountMenuItem";
import { useDiversifiedAuth, type AuthUser } from "./authContext";

export type { AuthMenuItem };

export interface AuthNavControlProps {
  /** mobile is a row inside a menu sheet. The others are the round button. */
  variant?: "default" | "header" | "studio" | "mobile";
  returnTo?: string;
  className?: string;
  extraMenuItems?: AuthMenuItem[];
  /** Goes up when something else opens on the page, which closes this menu. */
  closeSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

const ITEMS = '[role^="menuitem"]:not([disabled])';
const itemsIn = (menu: HTMLElement | null): HTMLElement[] => Array.from(menu?.querySelectorAll<HTMLElement>(ITEMS) ?? []);

function nameOf(user: AuthUser): string {
  const full = [user.firstName?.trim(), user.lastName?.trim()].filter(Boolean).join(" ");
  return (user.firstName?.trim() && full) || user.email.split("@")[0]?.trim() || ACCOUNT_MENU.someone;
}

const initialOf = (user: AuthUser): string => (user.firstName?.trim() || user.email.trim() || "U")[0].toUpperCase();

/** Signing out also clears what this device remembers about the learner's progress. */
function SignOut({ className, role }: { className: string; role?: "menuitem" }) {
  const { signOutAction } = useDiversifiedAuth();
  return (
    <form action={signOutAction} onSubmit={forgetProgress} role={role ? "none" : undefined}>
      <button type="submit" role={role} className={className}><span aria-hidden="true"><LogOut size={16} /></span><b>{ACCOUNT_MENU.signOut}</b></button>
    </form>
  );
}

function LightOrDark() {
  const [theme, setTheme] = useTheme();
  return (
    <div className="account-light" role="group" aria-label={ACCOUNT_MENU.appearance}>
      <button type="button" role="menuitemradio" aria-checked={theme === "light"} onClick={() => setTheme("light")}><Sun size={16} aria-hidden="true" />{ACCOUNT_MENU.light}</button>
      <button type="button" role="menuitemradio" aria-checked={theme === "dark"} onClick={() => setTheme("dark")}><Moon size={16} aria-hidden="true" />{ACCOUNT_MENU.dark}</button>
    </div>
  );
}

type MenuProps = Pick<AuthNavControlProps, "className" | "extraMenuItems" | "closeSignal" | "onOpenChange"> & { user: AuthUser };

function AccountMenu({ user, className, extraMenuItems = [], closeSignal = 0, onOpenChange }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [seenSignal, setSeenSignal] = useState(closeSignal);
  if (closeSignal !== seenSignal) {
    setSeenSignal(closeSignal);
    if (closeSignal !== 0) setOpen(false);
  }
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const startAt = useRef<"first" | "last">("first");

  const show = (from: "first" | "last") => {
    startAt.current = from;
    setOpen(true);
    onOpenChange?.(true);
  };
  const close = useCallback((backToButton = false) => {
    setOpen(false);
    onOpenChange?.(false);
    if (backToButton) button.current?.focus();
  }, [onOpenChange]);

  useEffect(() => {
    if (open) itemsIn(menu.current).at(startAt.current === "last" ? -1 : 0)?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPress = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close(true);
    };
    document.addEventListener("pointerdown", onPress);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    show(e.key === "ArrowUp" ? "last" : "first");
  };
  const onMenuKey = (e: KeyboardEvent) => {
    if (e.key === "Tab") return close();
    const items = itemsIn(menu.current);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at < 1 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items.at(to === items.length ? 0 : to)?.focus();
  };

  return (
    <div ref={root} className={clsx("account", className)}>
      <button ref={button} type="button" className="account-button" aria-label={ACCOUNT_MENU.label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => (open ? close() : show("first"))} onKeyDown={onButtonKey}>
        <span aria-hidden="true">{initialOf(user)}</span>
      </button>
      {open ? (
        <div ref={menu} id={id} role="menu" aria-label={ACCOUNT_MENU.label} className="pl account-menu" onKeyDown={onMenuKey}>
          <p className="account-who"><b>{nameOf(user)}</b>{user.email}</p>
          <LightOrDark />
          {extraMenuItems.map((item, i) => (
            <div key={item.id} role="none" data-apart={i > 0 && item.separatorBefore ? true : undefined}><AccountMenuItem item={item} onClose={close} /></div>
          ))}
          <SignOut className="account-line" role="menuitem" />
        </div>
      ) : null}
    </div>
  );
}

export function AuthNavControl({ variant = "default", returnTo, className, ...menu }: AuthNavControlProps) {
  const { enabled, loading, user } = useDiversifiedAuth();
  const row = variant === "mobile";
  if (!enabled) return null;
  if (loading) return <span aria-hidden="true" className={clsx(row ? "account-row" : "account-button", className)} />;
  if (!user) {
    const href = returnTo ? `/login?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}` : "/login";
    // A plain link: a Next.js prefetch would start the sign-in before anyone asked for it.
    return <a href={href} className={clsx("account-in", className)}><LogIn size={16} aria-hidden="true" />{NAV.signIn}</a>;
  }
  if (!row) return <AccountMenu user={user} className={className} {...menu} />;
  return (
    <div className={clsx("account-row", className)}>
      <span className="account-button" aria-hidden="true">{initialOf(user)}</span>
      <b>{nameOf(user)}</b>
      <SignOut className="account-line" />
    </div>
  );
}
