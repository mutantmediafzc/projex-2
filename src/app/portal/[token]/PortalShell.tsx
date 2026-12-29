"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PortalContext, SHORT, availableSections, waitingFor, type PortalOverview, type PortalSection } from "./portalData";
import { SectionIcon } from "./icons";

/**
 * The portal's app frame: a top bar with the client's name, a sidebar on desktop and a bottom tab bar on
 * phones (Home plus up to three sections, the rest under More). Loads the client's overview once.
 */
export default function PortalShell({ token, children }: { token: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [data, setData] = useState<PortalOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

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
        {/* Desktop sidebar: a soft floating panel */}
        <aside className="m-4 mr-0 hidden w-64 shrink-0 flex-col rounded-[28px] bg-[#F3F6F9] print:!hidden md:flex">
          <div className="flex items-center gap-3 px-5 pb-5 pt-6">
            {logo}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{data?.company.name ?? " "}</p>
              <p className="text-xs text-[#647382]">Client portal</p>
            </div>
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto px-3">
            {sections.map((s) => {
              const count = waitingFor(data, s.key);
              const active = s.key === current;
              return (
                <Link
                  key={s.key}
                  href={`${base}${s.path}`}
                  className={`flex items-center gap-3 rounded-full px-4 py-3 text-sm font-semibold ${active ? "bg-[#0E2338] text-white" : "text-[#5B6B7A] hover:bg-white"}`}
                >
                  <SectionIcon section={s.key} className="h-5 w-5" />
                  <span className="flex-1">{s.label}</span>
                  {s.key !== "home" && count > 0 && <span className="rounded-full bg-[#22C1E1] px-2 py-0.5 text-[11px] font-bold text-[#0E2338]">{count}</span>}
                </Link>
              );
            })}
          </nav>
          <div className="px-6 py-6">
            <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="h-4 w-auto" />
            <p className="mt-2 text-[11px] text-[#647382]">Created by Mutant Media</p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="shrink-0 bg-white px-5 pb-3 print:hidden md:px-10 md:pb-2 md:pt-8" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[#647382]">{data?.company.name ?? " "}</p>
                <h1 className="truncate text-[28px] font-extrabold leading-tight tracking-[-0.02em] md:text-[32px]">{title}</h1>
              </div>
              <span className="md:hidden">{logo}</span>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain print:overflow-visible md:px-2" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 7rem)" }}>
            {data ? children : <Skeleton />}
          </main>
        </div>

        {/* Phone tab bar: a floating pill; the open section grows into a navy pill with its name */}
        <nav
          className="fixed inset-x-4 z-30 flex items-center justify-between rounded-full bg-white p-2 shadow-[0_8px_28px_rgba(14,35,56,0.14)] print:hidden md:hidden"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
          aria-label="Sections"
        >
          {barSections.map((s) => {
            const count = waitingFor(data, s.key);
            const active = s.key === current;
            return active ? (
              <Link key={s.key} href={`${base}${s.path}`} onClick={() => setMoreOpen(false)} aria-current="page" className="flex items-center gap-2 rounded-full bg-[#0E2338] px-4 py-3 text-[13px] font-semibold text-white">
                <SectionIcon section={s.key} className="h-5 w-5" />
                {SHORT[s.key]}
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
              className={`flex h-11 items-center justify-center gap-2 rounded-full ${moreSections.some((s) => s.key === current) || moreOpen ? "bg-[#0E2338] px-4 text-[13px] font-semibold text-white" : "w-12 text-[#647382]"}`}
            >
              {moreSections.some((s) => s.key === current) ? (
                <>
                  <SectionIcon section={current} className="h-5 w-5" />
                  {SHORT[current]}
                </>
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
          <div className="fixed inset-0 z-20 flex items-end bg-[#0E2338]/30 md:hidden" onClick={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
            <div className="w-full rounded-t-[28px] bg-white px-4 pt-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6.5rem)" }}>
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
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-8">
      <div className="h-32 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
        <div className="h-24 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
      </div>
      <div className="h-48 animate-pulse rounded-[28px] bg-[#F3F6F9]" />
    </div>
  );
}
