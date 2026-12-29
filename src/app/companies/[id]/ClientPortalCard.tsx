"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Portal = { token: string; enabled: boolean };

/**
 * Company > Client portal: the one private link that shows this client everything Mutant Media does for
 * them (calendars and approvals, SEO & GEO, ads, websites, invoices). Create, copy, turn off or on.
 */
export default function ClientPortalCard({ companyId, className }: { companyId: string; className: string }) {
  const [portal, setPortal] = useState<Portal | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("client_portals")
      .select("token, enabled")
      .eq("company_id", companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        setPortal((data as Portal | null) ?? null);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [companyId]);

  const url = portal ? `${window.location.origin}/portal/${portal.token}` : "";

  async function copy(link = url) {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied");
    } catch {
      setNote("Couldn't copy. Open the portal and copy the address.");
    }
    window.setTimeout(() => setNote(null), 2500);
  }

  async function create() {
    setBusy(true);
    const { data: session } = await supabaseClient.auth.getSession();
    const { data, error } = await supabaseClient
      .from("client_portals")
      .insert({ company_id: companyId, created_by_user_id: session.session?.user.id ?? null })
      .select("token, enabled")
      .single();
    setBusy(false);
    if (error || !data) return setNote("Couldn't create the portal. Try again.");
    setPortal(data as Portal);
    void copy(`${window.location.origin}/portal/${(data as Portal).token}`);
  }

  async function toggle() {
    if (!portal) return;
    setBusy(true);
    const { error } = await supabaseClient.from("client_portals").update({ enabled: !portal.enabled }).eq("company_id", companyId);
    setBusy(false);
    if (error) return setNote("Couldn't change it. Try again.");
    setPortal({ ...portal, enabled: !portal.enabled });
  }

  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Client portal</h2>
        {portal && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${portal.enabled ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-500"}`}>{portal.enabled ? "On" : "Off"}</span>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-500">One link for the client to see and approve everything: social, SEO &amp; GEO, Email &amp; WhatsApp, ads, websites and invoices.</p>
      {!loaded ? null : portal ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void copy()} disabled={!portal.enabled} className="no-lift rounded-full bg-brand-brown px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40">
            Copy link
          </button>
          <a href={url} target="_blank" rel="noreferrer" className="no-lift rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50">
            Open
          </a>
          <button type="button" onClick={() => void toggle()} disabled={busy} className="no-lift text-xs font-semibold text-slate-500 hover:underline disabled:opacity-50">
            {portal.enabled ? "Turn off" : "Turn on"}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => void create()} disabled={busy} className="no-lift mt-3 rounded-full bg-brand-brown px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {busy ? "Creating…" : "Create portal link"}
        </button>
      )}
      {note && <p className="mt-2 text-xs text-brand-olive">{note}</p>}
    </section>
  );
}
