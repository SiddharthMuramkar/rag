// Server-safe theme constants. The root layout inlines THEME_INIT_SCRIPT in <head>
// so the saved or OS-preferred theme and browser theme-color are applied before the
// first paint. Keep this file free of "use client" and React imports: the layout is
// a Server Component.

export const THEME_STORAGE_KEY = "ragbot-theme";
export const THEME_COLOR_LIGHT = "#ffffff";
export const THEME_COLOR_DARK = "#10120f";

// Reads the saved choice ("dark" | "light") and falls back to OS prefers-color-scheme
// when no explicit preference is stored. Storage can be blocked or throw (private
// windows, disabled site data), so reads are wrapped in try/catch (decision D11).
export const THEME_INIT_SCRIPT = `(function(){try{var s=null;try{s=window.localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});}catch(e){}var d=s==="dark"||(s!=="light"&&typeof window.matchMedia==="function"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;var cs=d?"dark":"light";r.classList.toggle("dark",d);r.dataset.theme=cs;r.style.colorScheme=cs;var c=d?${JSON.stringify(
  THEME_COLOR_DARK,
)}:${JSON.stringify(
  THEME_COLOR_LIGHT,
)};var m=document.querySelector('meta[name="theme-color"]');if(!m&&document.head){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m);}if(m){m.setAttribute("content",c);}var sm=document.querySelector('meta[name="color-scheme"]');if(!sm&&document.head){sm=document.createElement("meta");sm.name="color-scheme";document.head.appendChild(sm);}if(sm){sm.setAttribute("content",cs);}}catch(e){}})();`;
