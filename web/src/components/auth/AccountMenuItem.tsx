"use client";

// One line in the account menu: a link, something to do, or a setting with a tick.

import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export interface AuthMenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  href?: string;
  onSelect?: () => void;
  disabled?: boolean;
  /** On a link, the page they're on. On anything else, a setting that is on or off. */
  active?: boolean;
  tone?: "default" | "danger";
  separatorBefore?: boolean;
}

const isPage = (href: string): boolean => href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/api/");

export function AccountMenuItem({ item, onClose }: { item: AuthMenuItem; onClose: () => void }) {
  const inside = (
    <>
      {item.icon ? <span aria-hidden="true">{item.icon}</span> : null}
      <b>{item.label}{item.description ? <small>{item.description}</small> : null}</b>
      {item.active ? <Check size={16} aria-hidden="true" /> : null}
    </>
  );
  const pick = () => {
    onClose();
    item.onSelect?.();
  };
  if (item.href && !item.disabled) {
    if (!isPage(item.href)) return <a href={item.href} role="menuitem" className="account-line" onClick={pick}>{inside}</a>;
    return <Link href={item.href} role="menuitem" className="account-line" aria-current={item.active ? "page" : undefined} onClick={pick}>{inside}</Link>;
  }
  const setting = typeof item.active === "boolean";
  return (
    <button type="button" role={setting ? "menuitemcheckbox" : "menuitem"} aria-checked={setting ? item.active : undefined} className="account-line" data-tone={item.tone} disabled={item.disabled} onClick={pick}>
      {inside}
    </button>
  );
}
