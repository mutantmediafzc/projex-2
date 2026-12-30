"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PortalContext, SHORT, availableSections, waitingFor, type PortalOverview, type PortalSection } from "./portalData";
import { SectionIcon } from "./icons";
import NotificationCenter from "./NotificationCenter";

// Pages that lay out their own title (with tabs beside it), so the shell doesn't add one.
const OWN_HEADING: PortalSection[] = ["home", "social", "seo", "email", "ads", "website", "invoices"];

const NAV_GROUPS: { label: string; keys: PortalSection[] }[] = [
  { label: "Overview", keys: ["home"] },
  { label: "Services", keys: ["social", "seo", "email", "ads", "website"] },
  { label: "Finance", keys: ["invoices"] },
];

const SUBTITLE: Record<PortalSection, (waiting: number) => string> = {
  home: (w) => (w ? `${w} ${w === 1 ? "item is" : "items are"} waiting for your approval` : "Everything we do for you, in one place"),
  social: () => "Your content calendar · open a post to approve it or ask for changes",
  seo: () => "Results, strategy, articles and monthly reports",
  email: () => "Your email and WhatsApp campaigns",
  ads: () => "Spend, leads and results for each month",
  website: () => "Progress on your website and app projects",
  invoices: () => "Your invoices and quotes",
};

/**
 * The portal's app frame: a top bar with the client's name, a sidebar on desktop and a bottom tab bar on
 * phones (Home plus up to three sections, the rest under More). Loads the client's overview once.
 */
export default function PortalShell({ token, children }: { token: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [data, setData] = useState<PortalOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpenState] = useState(false);
  const [moreClosing, setMoreClosing] = useState(false);
  // The phone dock sits at 90% and shrinks another 10% while scrolling down; scrolling up brings it back.
  const [dockSmall, setDockSmall] = useState(false);
  const lastScroll = useRef(0);
  const onMainScroll = (event: React.UIEvent<HTMLElement>) => {
    const y = event.currentTarget.scrollTop;
    const delta = y - lastScroll.current;
    if (Math.abs(delta) < 6) return;
    setDockSmall(delta > 0 && y > 40);
    lastScroll.current = y;
  };
  // Closing plays the slide-down first, then removes the sheet.
  const setMoreOpen = (next: boolean | ((open: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(moreOpen) : next;
    if (value) {
      setMoreClosing(false);
      setMoreOpenState(true);
      return;
    }
    if (!moreOpen || moreClosing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMoreOpenState(false);
      return;
    }
    setMoreClosing(true);
    window.setTimeout(() => {
      setMoreClosing(false);
      setMoreOpenState(false);
    }, 200);
  };

  const load = useCallback(() => {
    fetch(`/api/portal/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (!ok) setError((body as { error?: string }).error ?? "This link isn't working.");
        else {
          setError(null);
          setData(body as PortalOverview);
        }
      })
      .catch(() => setError("Couldn't connect. Check your internet and try again."));
  }, [token]);

  useEffect(() => {
    load();
    // Refresh every minute while the portal is on screen, so new approvals, invoices and reports show up (with a chime).
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const base = `/portal/${token}`;
  const segment = pathname.slice(base.length).split("/")[1] ?? "";
  const current: PortalSection = (["social", "seo", "email", "ads", "website", "invoices"].includes(segment) ? segment : "home") as PortalSection;
  const sections = availableSections(data);
  const hrefFor = (key: PortalSection) => `${base}${sections.find((s) => s.key === key)?.path ?? ""}`;
  // Phones: Home and the first three sections in the bar, the rest under More.
  const barSections = sections.length > 5 ? sections.slice(0, 4) : sections;
  const moreSections = sections.length > 5 ? sections.slice(4) : [];
  const title = sections.find((s) => s.key === current)?.label ?? "Home";
  const waitingTotal = waitingFor(data, "home");
  const firstApproval = data?.notifications.find((n) => n.kind === "approval") ?? null;
  // The client's own time of day (only once data is in, so the server and browser render alike).
  const hour = data ? new Date().getHours() : 12;
  const greeting = data ? (hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening") : " ";

  if (error) {
    return (
      <div className="fixed inset-0 z-10 flex flex-col items-center justify-center bg-white p-6 text-center">
        <div className="w-full max-w-sm rounded-[20px] border border-[#ECEAE4] bg-white px-7 py-9">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="mx-auto mb-6 h-5 w-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Portal unavailable</h1>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  const logo = data?.company.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={data.company.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full border border-[#E8E6E0] bg-white object-contain p-0.5" />
  ) : (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EEF6E2] text-base font-bold text-[#2F5BD3]">{data ? data.company.name.charAt(0) : ""}</span>
  );

  return (
    <PortalContext.Provider value={{ token, data, error, reload: load }}>
      <div
        onContextMenu={(e) => (e.target as HTMLElement).closest("img, video") && e.preventDefault()}
        onDragStart={(e) => (e.target as HTMLElement).closest("img, video") && e.preventDefault()}
        className="fixed inset-0 z-10 flex bg-white text-[#111111] md:bg-[#F4F3EF] md:bg-[radial-gradient(ellipse_at_top_right,#EEF4DF_0%,rgba(244,243,239,0)_45%)] print:static print:block print:bg-white">
        {/* Desktop sidebar: a white floating panel; logo, grouped sections, the client at the bottom */}
        <aside className="portal-slide-in m-4 mr-0 hidden w-[17rem] shrink-0 flex-col rounded-[28px] border border-[#ECEAE4] bg-white px-3 pb-3 pt-5 print:!hidden md:flex">
          <div className="flex h-10 items-center px-3">
            <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="h-6 w-auto" />
          </div>
          <nav className="mt-6 flex-1 overflow-y-auto">
            {NAV_GROUPS.map((group) => {
              const items = sections.filter((s) => group.keys.includes(s.key));
              if (!items.length) return null;
              return (
                <div key={group.label} className="mb-5">
                  <p className="px-3 pb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[#8F8D87]">{group.label}</p>
                  <div className="space-y-0.5">
                    {items.map((s) => {
                      const count = waitingFor(data, s.key);
                      const active = s.key === current;
                      return (
                        <Link
                          key={s.key}
                          href={`${base}${s.path}`}
                          className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-[14px] ${active ? "bg-[#111111] font-medium text-white" : "text-[#3A3A36] hover:bg-[#F4F3EF]"}`}
                        >
                          <SectionIcon section={s.key} className="h-[18px] w-[18px]" />
                          <span className="flex-1">{s.label}</span>
                          {s.key !== "home" && count > 0 && (
                            <span className={`rounded-md px-1.5 text-[11px] font-medium ${active ? "bg-white/15 text-white" : "bg-[#F1F0EC] text-[#6B6A65]"}`}>{count}</span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
          <div className="flex items-center gap-3 rounded-2xl border border-[#ECEAE4] bg-[#F7F6F3] px-3 py-3">
            {logo}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{data?.company.name ?? " "}</p>
              <p className="text-xs text-[#6B6A65]">Client portal</p>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar. Phone: two floating pills with the dock's shadow, the client (logo and greeting) on the left
              and the bell on the right; they slide away while scrolling down and come back on the way up. No
              transform while shown, so the bell's full-page notifications (position: fixed) still cover the screen.
              Desktop: a floating bar with the breadcrumb, alerts, the next approval and the client's logo. */}
          <header
            className={`fixed inset-x-0 top-0 z-30 px-4 transition-transform duration-300 ease-out motion-reduce:transition-none print:hidden md:relative md:z-20 md:shrink-0 md:translate-none md:px-4 md:pb-0 md:pt-4 lg:pr-4 ${dockSmall && !moreOpen ? "-translate-y-[140%]" : ""}`}
            style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
          >
            <div className="flex items-center gap-3 md:rounded-[22px] md:border md:border-[#ECEAE4] md:bg-white/80 md:px-5 md:py-3 md:backdrop-blur">
              <div className="flex h-12 min-w-0 items-center gap-2.5 rounded-full bg-white py-1 pl-1 pr-5 shadow-[0_8px_28px_rgba(17,17,17,0.14)] md:hidden">
                {logo}
                <div className="min-w-0">
                  <p className="truncate text-[11px] leading-tight text-[#6B6A65]">{greeting}</p>
                  <p className="truncate text-[15px] font-semibold leading-tight">{data?.company.name ?? " "}</p>
                </div>
              </div>
              <div className="flex-1 md:hidden" />
              <p className="hidden min-w-0 flex-1 truncate text-sm md:block">
                <Link href={base} className="text-[#8F8D87] hover:text-[#111111]">
                  Client portal
                </Link>
                <span className="mx-2 text-[#CFCCC5]">/</span>
                <span className="font-medium">{title}</span>
              </p>
              <NotificationCenter />
              {firstApproval && (
                <Link href={`${base}${firstApproval.href}`} className="hidden h-11 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90 md:flex">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m5 12 5 5 9-10" />
                  </svg>
                  Review {waitingTotal}
                </Link>
              )}
              <span className="hidden md:block">{logo}</span>
            </div>
          </header>

          <main onScroll={onMainScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain print:overflow-visible" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 7rem)" }}>
            {/* Phone: room for the floating pills, then the section title, which scrolls with the page */}
            <div className="md:hidden" style={{ height: "calc(max(0.75rem, env(safe-area-inset-top)) + 3.75rem)" }} />
            {current !== "home" && <p className="truncate px-4 pb-1 pt-2 text-[28px] font-semibold leading-tight tracking-[-0.03em] md:hidden">{title}</p>}
            {/* Desktop page heading */}
            <div className={`hidden px-6 pb-2 pt-7 lg:px-8 ${data && !OWN_HEADING.includes(current) ? "md:block" : ""}`}>
              <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em]">{title}</h1>
              <p className="mt-1 text-[15px] text-[#6B6A65]">{SUBTITLE[current](waitingTotal)}</p>
            </div>
            {data ? (
              // Keyed by page, so arriving on any page plays its entrance again.
              <div key={pathname} className={current === "home" ? "" : "portal-enter"}>
                {children}
              </div>
            ) : (
              <Skeleton />
            )}
          </main>
        </div>

        {/* Phone tab bar: a floating pill; the open section grows into a navy pill with its name */}
        <nav
          className={`fixed inset-x-4 z-30 flex origin-bottom items-center justify-between rounded-full bg-white p-2 shadow-[0_8px_28px_rgba(17,17,17,0.14)] transition-transform duration-300 ease-out motion-reduce:transition-none print:hidden md:hidden ${dockSmall && !moreOpen ? "scale-[0.81]" : "scale-[0.9]"}`}
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
          aria-label="Sections"
        >
          {barSections.map((s) => {
            const count = waitingFor(data, s.key);
            const active = s.key === current;
            return active ? (
              <Link key={s.key} href={`${base}${s.path}`} onClick={() => setMoreOpen(false)} aria-current="page" aria-label={SHORT[s.key]} className="flex h-12 items-center justify-center rounded-full bg-[#111111] px-6 text-white">
                <SectionIcon section={s.key} className="h-6 w-6" />
              </Link>
            ) : (
              <Link key={s.key} href={`${base}${s.path}`} onClick={() => setMoreOpen(false)} aria-label={SHORT[s.key]} className="relative flex h-11 w-12 items-center justify-center text-[#6B6A65]">
                <SectionIcon section={s.key} className="h-6 w-6" />
                {s.key !== "home" && count > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-[#A3D65C] px-1 text-center text-[10px] font-bold leading-[18px] text-[#111111]">{count}</span>}
              </Link>
            );
          })}
          {moreSections.length > 0 && (
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="More sections"
              className={`flex items-center justify-center rounded-full ${moreSections.some((s) => s.key === current) || moreOpen ? "h-12 bg-[#111111] px-6 text-white" : "h-11 w-12 text-[#6B6A65]"}`}
            >
              {moreSections.some((s) => s.key === current) ? (
                <SectionIcon section={current} className="h-6 w-6" />
              ) : (
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
              )}
            </button>
          )}
        </nav>

        {/* More sheet */}
        {moreOpen && (
          <div className={`fixed inset-0 z-20 flex items-end bg-[#111111]/30 md:hidden ${moreClosing ? "portal-backdrop-closing" : "portal-backdrop"}`} onClick={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
            <div className={`w-full rounded-t-[28px] bg-white px-4 pt-3 ${moreClosing ? "portal-sheet-closing" : "portal-sheet"}`} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6.5rem)" }}>
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E8E6E0]" />
              {moreSections.map((s) => (
                <Link key={s.key} href={hrefFor(s.key)} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-base font-semibold text-[#111111] active:bg-[#F3F2EE]">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F3F2EE]">
                    <SectionIcon section={s.key} className="h-5 w-5" />
                  </span>
                  {s.label}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </PortalContext.Provider>
  );
}

function Skeleton() {
  return (
    <div className="w-full space-y-4 px-4 py-4 md:px-6 lg:px-8">
      <div className="h-32 animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        <div className="h-24 animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
      </div>
      <div className="h-48 animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
    </div>
  );
}
