// Server-safe theme constants. The root layout inlines THEME_INIT_SCRIPT in <head>
// so the saved or OS-preferred theme is applied before the first paint. Keep this
// file free of "use client" and React imports: the layout is a Server Component.

export const THEME_STORAGE_KEY = "ragbot-theme";

// Reads the saved choice ("dark" | "light") and falls back to OS prefers-color-scheme
// when no explicit preference is stored. Storage can be blocked or throw (private
// windows, disabled site data), so reads are wrapped in try/catch (decision D11).
export const THEME_INIT_SCRIPT = `(function(){try{var s=null;try{s=window.localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});}catch(e){}var d=s==="dark"||(s!=="light"&&typeof window.matchMedia==="function"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d){document.documentElement.classList.add("dark");document.documentElement.setAttribute("data-theme","dark");}else{document.documentElement.classList.remove("dark");document.documentElement.removeAttribute("data-theme");}}catch(e){}})();`;
