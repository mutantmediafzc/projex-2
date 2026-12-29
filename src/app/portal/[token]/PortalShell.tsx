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
      <div className="fixed inset-0 z-10 flex flex-col items-center justify-center bg-brand-cream p-6 text-center">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white px-7 py-9">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="mx-auto mb-6 h-5 w-auto" />
          <h1 className="text-lg font-semibold text-slate-900">Portal unavailable</h1>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  const logo = data?.company.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={data.company.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5" />
  ) : (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-olive text-base font-bold text-white">{data ? data.company.name.charAt(0) : ""}</span>
  );

  return (
    <PortalContext.Provider value={{ token, data, error, reload: load }}>
      <div className="fixed inset-0 z-10 flex bg-brand-cream text-slate-900 print:static print:block">
        {/* Desktop sidebar */}
        <aside className="hidden print:!hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
          <div className="flex items-center gap-3 px-5 pb-4 pt-6">
            {logo}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{data?.company.name ?? " "}</p>
              <p className="text-xs text-slate-500">Client portal</p>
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
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? "bg-brand-olive-tint text-brand-brown" : "text-slate-600 hover:bg-slate-50"}`}
                >
                  <SectionIcon section={s.key} className="h-5 w-5" />
                  <span className="flex-1">{s.label}</span>
                  {s.key !== "home" && count > 0 && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">{count}</span>}
                </Link>
              );
            })}
          </nav>
          <div className="px-5 py-5">
            <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} className="h-4 w-auto opacity-70" />
            <p className="mt-2 text-[11px] text-slate-400">Created by Mutant Media</p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="shrink-0 print:hidden border-b border-slate-200 bg-brand-cream/95 px-4 pb-3 backdrop-blur md:bg-white md:px-8 md:py-4" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
            <div className="flex items-center gap-3">
              <span className="md:hidden">{logo}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-500 md:hidden">{data?.company.name ?? " "}</p>
                <h1 className="truncate text-lg font-semibold md:text-xl">{title}</h1>
              </div>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain print:overflow-visible" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6rem)" }}>
            {data ? children : <Skeleton />}
          </main>
        </div>

        {/* Phone tab bar */}
        <nav
          className="fixed inset-x-0 bottom-0 z-30 print:hidden border-t border-slate-200 bg-white/95 backdrop-blur md:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="flex">
            {barSections.map((s) => {
              const count = waitingFor(data, s.key);
              const active = s.key === current;
              return (
                <Link key={s.key} href={`${base}${s.path}`} onClick={() => setMoreOpen(false)} className={`relative flex flex-1 flex-col items-center gap-0.5 pb-2 pt-2.5 text-[11px] font-medium ${active ? "text-brand-brown" : "text-slate-400"}`}>
                  <SectionIcon section={s.key} className="h-6 w-6" />
                  {SHORT[s.key]}
                  {s.key !== "home" && count > 0 && <span className="absolute right-[calc(50%-20px)] top-1.5 min-w-[18px] rounded-full bg-amber-500 px-1 text-center text-[10px] font-bold leading-[18px] text-white">{count}</span>}
                </Link>
              );
            })}
            {moreSections.length > 0 && (
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className={`flex flex-1 flex-col items-center gap-0.5 pb-2 pt-2.5 text-[11px] font-medium ${moreSections.some((s) => s.key === current) || moreOpen ? "text-brand-brown" : "text-slate-400"}`}
              >
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
                More
              </button>
            )}
          </div>
        </nav>

        {/* More sheet */}
        {moreOpen && (
          <div className="fixed inset-0 z-40 flex items-end bg-black/30 md:hidden" onClick={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
            <div className="w-full rounded-t-3xl bg-white px-4 pt-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 5.5rem)" }}>
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />
              {moreSections.map((s) => (
                <Link key={s.key} href={hrefFor(s.key)} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3.5 text-base font-medium text-slate-800 active:bg-slate-50">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-olive-tint text-brand-brown">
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
      <div className="h-32 animate-pulse rounded-3xl bg-white" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-24 animate-pulse rounded-3xl bg-white" />
        <div className="h-24 animate-pulse rounded-3xl bg-white" />
      </div>
      <div className="h-48 animate-pulse rounded-3xl bg-white" />
    </div>
  );
}
