/** Profile > Appearance: the user's theme choice, saved on this browser and applied to internal pages only. */

export type ThemeMode = "light" | "dark" | "custom";

export const APPEARANCE_KEY = "cream-appearance";
export const APPEARANCE_EVENT = "cream-appearance-change";

/** Custom palettes: each replaces Cream's greens. light = the lime highlight, accent = the green, tab = selected tabs. */
export const PALETTES = [
  { id: "ocean", name: "Ocean", light: "#A9DDF7", accent: "#2F7FB8", tab: "#3B8FD0" },
  { id: "coral", name: "Coral", light: "#FFC2A3", accent: "#D9603A", tab: "#E8774F" },
  { id: "lavender", name: "Lavender", light: "#CDBBFF", accent: "#7652D6", tab: "#8A6BE0" },
  { id: "gold", name: "Gold", light: "#FFE07A", accent: "#B98A12", tab: "#D4A52A" },
  { id: "rose", name: "Rose", light: "#FFB8D2", accent: "#C23F74", tab: "#D2558A" },
] as const;

/** Pages that clients or the public see (no app shell): they always keep Cream's own colours. */
export const HEADLESS_ROUTES = ["/login", "/roca", "/strategy", "/reports", "/elitestory", "/public", "/project-completion", "/social-media/view", "/seo/view", "/email-whatsapp/view", "/portal", "/sign", "/timeline", "/privacy", "/terms", "/print"];

export function isHeadlessRoute(pathname: string) {
  return HEADLESS_ROUTES.some((route) => pathname === route || pathname.startsWith(route + "/"));
}

export function parseAppearance(raw: string | null): { mode: ThemeMode; palette: string } {
  let saved: { mode?: string; palette?: string } | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const mode: ThemeMode = saved?.mode === "dark" || saved?.mode === "custom" ? saved.mode : "light";
  const palette = PALETTES.some((p) => p.id === saved?.palette) ? (saved!.palette as string) : PALETTES[0].id;
  return { mode, palette };
}

/** Sets (or clears) data-theme and data-palette on <html> for the given page. */
export function applyAppearance(pathname: string, raw: string | null) {
  const root = document.documentElement;
  const { mode, palette } = parseAppearance(raw);
  const own = !isHeadlessRoute(pathname);
  if (own && mode === "custom") root.setAttribute("data-palette", palette);
  else root.removeAttribute("data-palette");
  if (own && mode === "dark") root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
}

/** The same, as an inline script for <head>, so the colours are right before the first paint. */
export const APPEARANCE_BOOT_SCRIPT = `(function(){try{var p=location.pathname,h=${JSON.stringify(HEADLESS_ROUTES)};for(var i=0;i<h.length;i++){if(p===h[i]||p.indexOf(h[i]+"/")===0)return;}var a=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)})||"null");if(!a)return;var d=document.documentElement,ids=${JSON.stringify(PALETTES.map((p) => p.id))};if(a.mode==="custom"&&ids.indexOf(a.palette)>-1)d.setAttribute("data-palette",a.palette);if(a.mode==="dark")d.setAttribute("data-theme","dark");}catch(e){}})();`;
