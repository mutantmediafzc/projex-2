"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PortalContext, SHORT, availableSections, waitingFor, type PortalOverview, type PortalSection } from "./portalData";
import { SectionIcon } from "./icons";
import NotificationCenter from "./NotificationCenter";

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
  // The client's own time of day (only once data is in, so the server and browser render alike).
  const hour = data ? new Date().getHours() : 12;
  const greeting = data ? (hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening") : " ";

  if (error) {
    return (
      <div className="fixed inset-0 z-10 flex flex-col items-center justify-center bg-white p-6 text-center">
        <div className="w-full max-w-sm rounded-[28px] bg-[#F3F6F9] px-7 py-9">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="mx-auto mb-6 h-5 w-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Portal unavailable</h1>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  const logo = data?.company.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={data.company.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full border border-[#E2E8EE] bg-white object-contain p-0.5" />
  ) : (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E6F7FB] text-base font-bold text-[#0A7D9A]">{data ? data.company.name.charAt(0) : ""}</span>
  );

  return (
    <PortalContext.Provider value={{ token, data, error, reload: load }}>
      <div className="fixed inset-0 z-10 flex bg-white text-[#0E2338] print:static print:block">
        {/* Desktop sidebar: laid out like Cream's own (logo top left, full height), in the portal colours */}
        <aside className="m-4 mr-0 hidden w-[17rem] shrink-0 flex-col rounded-[28px] bg-[#F3F6F9] px-3 py-4 print:!hidden md:flex">
          <div className="flex h-10 items-center px-3">
            <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="h-6 w-auto" />
          </div>
          <div className="h-6" />
          <nav className="flex-1 space-y-1 overflow-y-auto">
            {sections.map((s) => {
              const count = waitingFor(data, s.key);
              const active = s.key === current;
              return (
                <Link
                  key={s.key}
                  href={`${base}${s.path}`}
                  className={`flex items-center gap-3 whitespace-nowrap rounded-full px-3 py-2.5 text-sm font-semibold ${active ? "bg-[#0E2338] text-white" : "text-[#5B6B7A] hover:bg-white"}`}
                >
                  <SectionIcon section={s.key} className="h-5 w-5" />
                  <span className="flex-1">{s.label}</span>
                  {s.key !== "home" && count > 0 && <span className="rounded-full bg-[#22C1E1] px-2 py-0.5 text-[11px] font-bold text-[#0E2338]">{count}</span>}
                </Link>
              );
            })}
          </nav>
          <p className="px-3 pb-1 pt-4 text-[11px] text-[#647382]">Created by Mutant Media</p>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="shrink-0 bg-white px-4 pb-3 print:hidden md:px-6 md:pb-1 md:pt-6 lg:px-8" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
            {/* Phone: the client's logo and a greeting, the bell on the right, the section title below.
                Desktop: the section title, then the bell and the client top right (where Cream shows the signed-in person). */}
            <div className="flex items-center gap-3">
              <span className="md:hidden">{logo}</span>
              <div className="min-w-0 flex-1 md:hidden">
                <p className="truncate text-xs text-[#647382]">{greeting}</p>
                <p className="truncate text-base font-bold leading-tight">{data?.company.name ?? " "}</p>
              </div>
              <h1 className="hidden min-w-0 flex-1 truncate text-[32px] font-extrabold leading-tight tracking-[-0.02em] md:block">{title}</h1>
              <NotificationCenter />
              <div className="hidden shrink-0 items-center gap-3 rounded-full bg-[#F3F6F9] py-1.5 pl-1.5 pr-5 md:flex">
                {logo}
                <div className="min-w-0">
                  <p className="max-w-[16rem] truncate text-sm font-bold">{data?.company.name ?? " "}</p>
                  <p className="text-xs text-[#647382]">Client portal</p>
                </div>
              </div>
            </div>
            {current !== "home" && <p className="mt-4 truncate text-[28px] font-extrabold leading-tight tracking-[-0.02em] md:hidden">{title}</p>}
          </header>

          <main onScroll={onMainScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain print:overflow-visible" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 7rem)" }}>
            {data ? children : <Skeleton />}
          </main>
        </div>

        {/* Phone tab bar: a floating pill; the open section grows into a navy pill with its name */}
        <nav
          className={`fixed inset-x-4 z-30 flex origin-bottom items-center justify-between rounded-full bg-white p-2 shadow-[0_8px_28px_rgba(14,35,56,0.14)] transition-transform duration-300 ease-out motion-reduce:transition-none print:hidden md:hidden ${dockSmall && !moreOpen ? "scale-[0.81]" : "scale-[0.9]"}`}
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
          aria-label="Sections"
        >
          {barSections.map((s) => {
            const count = waitingFor(data, s.key);
            const active = s.key === current;
            return active ? (
              <Link key={s.key} href={`${base}${s.path}`} onClick={() => setMoreOpen(false)} aria-current="page" aria-label={SHORT[s.key]} className="flex h-12 items-center justify-center rounded-full bg-[#0E2338] px-6 text-white">
                <SectionIcon section={s.key} className="h-6 w-6" />
              </Link>
            ) : (
              <Link key={s.key} href={`${base}${s.path}`} onClick={() => setMoreOpen(false)} aria-label={SHORT[s.key]} className="relative flex h-11 w-12 items-center justify-center text-[#647382]">
                <SectionIcon section={s.key} className="h-6 w-6" />
                {s.key !== "home" && count > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-[#22C1E1] px-1 text-center text-[10px] font-bold leading-[18px] text-[#0E2338]">{count}</span>}
              </Link>
            );
          })}
          {moreSections.length > 0 && (
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="More sections"
              className={`flex items-center justify-center rounded-full ${moreSections.some((s) => s.key === current) || moreOpen ? "h-12 bg-[#0E2338] px-6 text-white" : "h-11 w-12 text-[#647382]"}`}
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
          <div className={`fixed inset-0 z-20 flex items-end bg-[#0E2338]/30 md:hidden ${moreClosing ? "portal-backdrop-closing" : "portal-backdrop"}`} onClick={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
            <div className={`w-full rounded-t-[28px] bg-white px-4 pt-3 ${moreClosing ? "portal-sheet-closing" : "portal-sheet"}`} style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6.5rem)" }}>
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E2E8EE]" />
              {moreSections.map((s) => (
                <Link key={s.key} href={hrefFor(s.key)} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-base font-semibold text-[#0E2338] active:bg-[#F3F6F9]">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F3F6F9]">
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
      <div className="h-32 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
        <div className="h-24 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
      </div>
      <div className="h-48 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
    </div>
  );
}
