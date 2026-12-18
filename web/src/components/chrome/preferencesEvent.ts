// Window event fired after the learner changes a saved preference from the
// account menu (today: "Unlock all lessons"). Pages that show lesson lists
// listen and reload their data. Framework-free so server-safe modules can import it.

export const PREFERENCES_CHANGED_EVENT = "diversified:preferences-changed";

export interface PreferencesChangedDetail {
  unlock_all: boolean;
}

export function dispatchPreferencesChanged(detail: PreferencesChangedDetail): void {
  window.dispatchEvent(
    new CustomEvent<PreferencesChangedDetail>(PREFERENCES_CHANGED_EVENT, { detail }),
  );
}

/** Subscribe; returns the unsubscribe function (use it as a useEffect cleanup). */
export function onPreferencesChanged(
  handler: (detail: PreferencesChangedDetail) => void,
): () => void {
  const listener = (event: Event) => {
    handler((event as CustomEvent<PreferencesChangedDetail>).detail);
  };
  window.addEventListener(PREFERENCES_CHANGED_EVENT, listener);
  return () => window.removeEventListener(PREFERENCES_CHANGED_EVENT, listener);
}
