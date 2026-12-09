// Server-safe theme constants. The root layout inlines THEME_INIT_SCRIPT in <head>
// so the saved theme is applied before the first paint. Keep this file free of
// "use client" and React imports: the layout is a Server Component.

export const THEME_STORAGE_KEY = "ragbot-theme";

// Reads the saved choice and adds both html.dark and data-theme="dark". Storage can be
// blocked or throw (private windows, disabled site data), so the whole read is wrapped
// in try/catch (decision D11). A failure leaves the default light theme.
export const THEME_INIT_SCRIPT = `(function(){try{if(window.localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)})==="dark"){document.documentElement.classList.add("dark");document.documentElement.setAttribute("data-theme","dark");}}catch(e){}})();`;
