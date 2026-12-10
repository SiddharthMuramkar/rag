"use client";

import { LogIn, LogOut } from "lucide-react";
import { swissButtonClass } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import { useDiversifiedAuth, type AuthUser } from "./authContext";

function getDisplayName(user: AuthUser): string {
  if (user.firstName?.trim()) return user.firstName.trim();
  const localPart = user.email.split("@")[0]?.trim();
  return localPart || "Account";
}

function getInitial(user: AuthUser): string {
  const source = user.firstName?.trim() || user.email.trim();
  return (source[0] ?? "U").toUpperCase();
}

export function AuthNavControl({
  variant = "header",
  className,
}: {
  variant?: "header" | "studio" | "mobile";
  className?: string;
}) {
  const { enabled, loading, user, signOutAction } = useDiversifiedAuth();

  if (!enabled) {
    return null;
  }

  if (loading) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-block animate-pulse rounded-full bg-[var(--fill-soft)]",
          variant === "studio" ? "h-8 w-20" : "h-9 w-20",
          className,
        )}
      />
    );
  }

  if (!user) {
    return (
      /* Native <a> prevents Next.js Link prefetch from starting auth navigation early. */
      <a
        href="/login"
        className={cn(
          variant === "studio"
            ? "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-transparent bg-[var(--fill-soft)] px-3 text-[13px] font-medium text-[var(--ink-2)] transition-[background-color,border-color,color] duration-150 hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] sm:h-8"
            : variant === "mobile"
              ? swissButtonClass("quiet-lg", "w-full justify-center")
              : swissButtonClass("quiet-sm"),
          className,
        )}
      >
        <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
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
          "flex items-center justify-between gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fill)] font-mono text-[12px] font-semibold text-[var(--on-fill)]"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-medium text-[var(--ink)]">{displayName}</p>
            <p className="truncate text-[12px] text-[var(--muted)]">{user.email}</p>
          </div>
        </div>
        <form action={signOutAction} className="shrink-0">
          <button type="submit" className={swissButtonClass("quiet-sm")}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    );
  }

  const isStudio = variant === "studio";

  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        title={user.email}
        className={cn(
          "inline-flex max-w-[160px] items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] pr-2.5 pl-1 text-[12.5px] font-medium text-[var(--ink)]",
          isStudio ? "hidden h-8 xl:inline-flex" : "h-9",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--fill)] font-mono text-[11px] font-semibold text-[var(--on-fill)]",
            isStudio ? "h-6 w-6" : "h-7 w-7",
          )}
        >
          {initial}
        </span>
        <span className="truncate">{displayName}</span>
      </span>

      <form action={signOutAction} className="inline-flex">
        <button
          type="submit"
          aria-label="Sign out"
          className={cn(
            isStudio
              ? "inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-full border border-transparent bg-[var(--fill-soft)] px-0 text-[13px] font-medium text-[var(--ink-2)] transition-[background-color,border-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-8 sm:w-auto sm:px-3"
              : swissButtonClass("quiet-sm"),
          )}
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span className={isStudio ? "hidden md:inline" : undefined}>Sign out</span>
        </button>
      </form>
    </div>
  );
}
