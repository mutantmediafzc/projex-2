"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Connection = { site_url: string; enabled: boolean; categories: string[]; authors: { id: string; name: string }[]; last_import_at: string | null };

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseClient.auth.getSession();
  return { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` };
}

/**
 * Settings > Website (Admins): the client's Mutant-built website, which Cream publishes articles to.
 * Import pulls in what is already on the site so Cream holds the full list.
 */
export default function WebsiteConnection({ clientId, canManage }: { clientId: string; canManage: boolean }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [siteUrl, setSiteUrl] = useState("");
  const [busy, setBusy] = useState<"save" | "import" | null>(null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("seo_site_connections")
      .select("site_url, enabled, categories, authors, last_import_at")
      .eq("project_id", clientId)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive || !data) return;
        setConnection(data as Connection);
        setSiteUrl(data.site_url as string);
      });
    return () => {
      alive = false;
    };
  }, [clientId]);

  async function save(enabled: boolean) {
    setBusy("save");
    setNote(null);
    try {
      const res = await fetch(`/api/seo/${clientId}/site-connection`, { method: "PUT", headers: await authHeaders(), body: JSON.stringify({ site_url: siteUrl, enabled }) });
      const body = (await res.json().catch(() => ({}))) as { connection?: Connection; error?: string };
      if (!res.ok || !body.connection) throw new Error(body.error ?? "Couldn't save.");
      setConnection(body.connection);
      setSiteUrl(body.connection.site_url);
      setNote({ tone: "ok", text: enabled ? "Saved. Scheduled articles with the Website platform are sent to this site." : "Paused. Cream stops sending articles to this site." });
    } catch (error) {
      setNote({ tone: "error", text: error instanceof Error ? error.message : "Couldn't save." });
    } finally {
      setBusy(null);
    }
  }

  async function runImport() {
    setBusy("import");
    setNote(null);
    try {
      const res = await fetch(`/api/seo/${clientId}/site-connection`, { method: "POST", headers: await authHeaders(), body: JSON.stringify({ action: "import" }) });
      const body = (await res.json().catch(() => ({}))) as { posts?: number; added?: number; updated?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Import failed.");
      setNote({ tone: "ok", text: `${body.posts} articles on the website: ${body.added} added to Cream, ${body.updated} matched and updated.` });
      setConnection((c) => (c ? { ...c, last_import_at: new Date().toISOString() } : c));
    } catch (error) {
      setNote({ tone: "error", text: error instanceof Error ? error.message : "Import failed." });
    } finally {
      setBusy(null);
    }
  }

  const on = connection?.enabled ?? false;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Website</h3>
          <p className="text-sm text-slate-500">
            For websites Mutant Media built. Articles marked Scheduled are sent here straight away; the site publishes them at 00:02 on their date and Cream marks them Live.
          </p>
        </div>
        {connection && (
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${on ? "bg-brand-olive-tint text-brand-olive" : "bg-slate-100 text-slate-600"}`}>{on ? "Connected" : "Paused"}</span>
        )}
      </div>
      <div className="flex max-w-2xl flex-wrap items-end gap-2">
        <label className="min-w-[16rem] flex-1">
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Website address</span>
          <input
            value={siteUrl}
            onChange={(event) => setSiteUrl(event.target.value)}
            placeholder="https://www.example.com"
            disabled={!canManage}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none disabled:bg-slate-50"
          />
        </label>
        {canManage && (
          <>
            <button type="button" disabled={busy !== null || !siteUrl.trim()} onClick={() => void save(true)} className="h-10 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {busy === "save" ? "Saving…" : connection ? "Save" : "Connect"}
            </button>
            {connection && (
              <button type="button" disabled={busy !== null} onClick={() => void save(!on)} className="h-10 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
                {on ? "Pause" : "Resume"}
              </button>
            )}
          </>
        )}
      </div>
      {connection && canManage && (
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
          <button type="button" disabled={busy !== null || !on} onClick={() => void runImport()} className="h-9 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
            {busy === "import" ? "Importing…" : "Import articles from the website"}
          </button>
          <span className="text-xs text-slate-500">
            {connection.last_import_at
              ? `Last imported ${new Date(connection.last_import_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.`
              : "Brings in what is already on the site, matched by title, so nothing is sent twice."}
          </span>
        </div>
      )}
      {note && <p className={`mt-3 text-sm ${note.tone === "ok" ? "text-brand-olive" : "text-rose-600"}`}>{note.text}</p>}
    </section>
  );
}
