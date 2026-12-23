"use client";

// Without a connection a link leads to the browser's own error page. A link that matters says so instead, and stays.

import { useEffect, useState } from "react";

/** `offline` is true from a press that couldn't go anywhere until the connection is back. */
export function useOffline() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const back = () => setOffline(false);
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);
  const onNavigate = (e: { preventDefault: () => void }) => {
    if (navigator.onLine) return;
    e.preventDefault();
    setOffline(true);
  };
  return { offline, onNavigate };
}
