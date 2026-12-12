"use client";

import { clearUserProgress } from "./useCourseProgress";

function signOutChannel(userId: string): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    return new BroadcastChannel(`course-progress-sign-out:${userId}`);
  } catch {
    return null;
  }
}

export function signOutCourseProgress(userId: string): void {
  clearUserProgress(userId);
  const channel = signOutChannel(userId);
  if (!channel) return;
  try {
    channel.postMessage(null);
  } catch {
    // The WorkOS sign-out should continue if this browser blocks cross-tab messages.
  } finally {
    channel.close();
  }
}

export function watchCourseProgressSignOut(userId: string): (() => void) | undefined {
  const channel = signOutChannel(userId);
  if (!channel) return;
  channel.onmessage = () => clearUserProgress(userId);
  return () => channel.close();
}
