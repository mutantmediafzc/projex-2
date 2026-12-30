"use client";

import { Suspense, use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import CreativesBoard from "@/components/creatives/CreativesBoard";
import type { CreativeClientStatus } from "@/lib/creatives";

type Company = { id: string; name: string; logo_url: string | null };

const CLIENT_STATUSES: CreativeClientStatus[] = ["active", "paused", "completed"];

export default function CreativesClientPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = use(params);
  const router = useRouter();
  const { role } = useUserRole();
  const isAdmin = role === "admin";
  const [company, setCompany] = useState<Company | null>(null);
  const [status, setStatus] = useState<CreativeClientStatus>("active");
  const [showSettings, setShowSettings] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [boardKey, setBoardKey] = useState(0);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabaseClient.from("companies").select("id, name, logo_url").eq("id", companyId).maybeSingle(),
      supabaseClient.from("creative_clients").select("status").eq("company_id", companyId).maybeSingle(),
    ]).then(([companyRes, statusRes]) => {
      if (!alive) return;
      setCompany((companyRes.data as Company | null) ?? null);
      const saved = statusRes.data?.status as string | undefined;
      setStatus(saved === "paused" || saved === "completed" ? saved : "active");
    });
    return () => {
      alive = false;
    };
  }, [companyId]);

  useEffect(() => {
    if (!showSettings) return;
    function onPointer(event: MouseEvent) {
      if (!settingsRef.current?.contains(event.target as Node)) setShowSettings(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setShowSettings(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [showSettings]);

  async function updateStatus(next: CreativeClientStatus) {
    const previous = status;
    setStatus(next);
    const { error: saveError } = await supabaseClient
      .from("creative_clients")
      .upsert({ company_id: companyId, status: next, updated_at: new Date().toISOString() }, { onConflict: "company_id" });
    if (saveError) {
      setStatus(previous);
      setError(saveError.message);
    }
  }

  async function deleteRequests() {
    setDeleting(true);
    // Removes the team's Performance Marketing and Branding requests for this client. Social posts stay in the Social Media calendar.
    const [adsRes, brandingRes] = await Promise.all([
      supabaseClient.from("ad_creatives").delete().eq("company_id", companyId),
      supabaseClient.from("branding_requests").delete().eq("company_id", companyId),
    ]);
    let deleteError = adsRes.error ?? brandingRes.error;
    // Takes the client off the Creatives list. Adding a new request for them brings them back.
    if (!deleteError) {
      const { error: hideError } = await supabaseClient
        .from("creative_clients")
        .upsert({ company_id: companyId, status: "removed", updated_at: new Date().toISOString() }, { onConflict: "company_id" });
      deleteError = hideError;
    }
    setDeleting(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setShowDeleteConfirm(false);
    setBoardKey((key) => key + 1);
    router.push("/creatives");
  }

  const clientName = company?.name ?? "Client";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Link href="/creatives" className="text-slate-500 hover:text-brand-olive">
            Creatives
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">{clientName}</span>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {company?.logo_url ? (
              <Image src={company.logo_url} alt="" width={48} height={48} className="h-12 w-12 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-olive text-lg font-bold text-white">{clientName.charAt(0)}</div>
            )}
            <h1 className="text-2xl font-semibold text-slate-900">{clientName}</h1>
          </div>

          <div ref={settingsRef} className="relative">
            <button
              type="button"
              onClick={() => setShowSettings((open) => !open)}
              aria-expanded={showSettings}
              className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
                showSettings ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
              }`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              Settings
            </button>

            {showSettings && (
              <div className="absolute right-0 top-11 z-50 w-80 rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="border-b border-slate-200 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-900">Client settings</p>
                  <p className="text-xs text-slate-500">Status saves as soon as you pick it.</p>
                </div>

                <div className="px-4 py-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Status</p>
                  <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-300">
                    {CLIENT_STATUSES.map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => void updateStatus(value)}
                        aria-pressed={status === value}
                        className={`h-9 text-sm font-medium capitalize ${status === value ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">Paused and completed calendars move off the Active list.</p>
                </div>

                {isAdmin && (
                  <div className="border-t border-slate-200 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowSettings(false);
                        setShowDeleteConfirm(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-rose-600 hover:text-rose-700"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                      </svg>
                      Delete this client&apos;s calendar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      </div>

      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <CreativesBoard key={boardKey} companyId={companyId} />
      </Suspense>

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
              <svg className="h-6 w-6 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Delete this calendar?</h3>
            <p className="mt-2 text-sm text-slate-600">
              This takes <strong>{clientName}</strong> off the Creatives list and permanently deletes its Performance Marketing and Branding requests. Social media
              posts stay in the client&apos;s Social Media calendar. Adding a new request for this client brings it back.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
                className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void deleteRequests()}
                disabled={deleting}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete calendar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
