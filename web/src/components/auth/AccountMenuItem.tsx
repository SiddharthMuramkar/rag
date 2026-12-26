"use client";

// One row inside a Liquid Glass account or overflow menu: a link, an action, or a toggle with a tick.
// Zero lucide-react / tailwind-merge imports to keep the /learn/[sessionId] initial JS budget under 200 KB.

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

function isInternalAppHref(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/api/");
}

function CheckIcon({ className }: { className?: string }) {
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
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** macOS-style switch drawn inside a menuitemcheckbox row (the row carries the semantics). */
function SwitchGlyph({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-state={on ? "on" : "off"}
      className={`relative inline-flex h-[18px] w-[30px] shrink-0 items-center rounded-full transition-colors duration-150 forced-colors:forced-color-adjust-none forced-colors:border motion-reduce:transition-none ${
        on
          ? "bg-[var(--blue)] forced-colors:border-[Highlight] forced-colors:bg-[Highlight]"
          : "bg-[color-mix(in_srgb,var(--ink)_50%,transparent)] forced-colors:border-[ButtonText] forced-colors:bg-[Canvas]"
      }`}
    >
      <span
        className={`absolute left-[2px] h-[14px] w-[14px] rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.3)] transition-transform duration-150 forced-colors:forced-color-adjust-none forced-colors:shadow-none motion-reduce:transition-none ${
          on
            ? "translate-x-[12px] bg-[var(--on-blue)] forced-colors:bg-[HighlightText]"
            : "translate-x-0 bg-white forced-colors:bg-[ButtonText]"
        }`}
      />
    </span>
  );
}

export function AccountMenuItem({
  item,
  onClose,
}: {
  item: AuthMenuItem;
  onClose: () => void;
}) {
  const itemClass = [
    "account-line flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--blue)]",
    item.disabled
      ? "cursor-not-allowed opacity-45"
      : item.tone === "danger"
        ? "cursor-pointer text-[var(--fin-risk-ink)] hover:bg-[var(--fin-risk-bg)] focus-visible:bg-[var(--fin-risk-bg)]"
        : "cursor-pointer text-[var(--ink)] hover:bg-[var(--glass-tile-hover)] focus-visible:bg-[var(--glass-tile-hover)]",
  ].join(" ");

  const isSetting = typeof item.active === "boolean" && !(item.href && !item.disabled);

  const inside = (
    <>
      {item.icon ? (
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-[var(--ink-2)] opacity-85"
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
      {isSetting ? (
        <SwitchGlyph on={item.active === true} />
      ) : item.active ? (
        <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" />
      ) : null}
    </>
  );

  const pick = () => {
    if (item.disabled) return;
    onClose();
    item.onSelect?.();
  };

  if (item.href && !item.disabled) {
    if (!isInternalAppHref(item.href)) {
      return (
        <a href={item.href} role="menuitem" className={itemClass} onClick={pick}>
          {inside}
        </a>
      );
    }
    return (
      <Link
        href={item.href}
        role="menuitem"
        className={itemClass}
        aria-current={item.active ? "page" : undefined}
        onClick={pick}
      >
        {inside}
      </Link>
    );
  }

  const setting = isSetting;
  return (
    <button
      type="button"
      role={setting ? "menuitemcheckbox" : "menuitem"}
      aria-checked={setting ? item.active : undefined}
      className={itemClass}
      data-tone={item.tone}
      disabled={item.disabled}
      onClick={pick}
    >
      {inside}
    </button>
  );
}
