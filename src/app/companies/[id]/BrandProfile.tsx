"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import type { BrandProfile as Profile } from "@/lib/brandProfile";

type Editable = Omit<Profile, "company_id" | "drafted_at" | "updated_at">;
const EMPTY: Editable = { tone: "", banned_words: [], audience: "", offers: "", key_messages: [], naming_rules: "", arabic_notes: "", ctas: [], hashtags: [], links: [] };

const TEXT: { key: "naming_rules" | "tone" | "audience" | "offers" | "arabic_notes"; label: string; help: string }[] = [
  { key: "naming_rules", label: "Naming rules", help: "How the client's name and products must be written, e.g. always 'Tappy Toes Nursery' in full." },
  { key: "tone", label: "Tone of voice", help: "How the client sounds." },
  { key: "audience", label: "Audience", help: "Who the content is for." },
  { key: "offers", label: "Offers and services", help: "What the client sells, with prices or packages where fixed." },
  { key: "arabic_notes", label: "Arabic notes", help: "Dialect, formality and fixed Arabic terms." },
];
const LISTS: { key: "banned_words" | "key_messages" | "ctas" | "hashtags" | "links"; label: string; help: string }[] = [
  { key: "banned_words", label: "Banned words", help: "Words and phrases never to use." },
  { key: "key_messages", label: "Key messages", help: "What every piece of content should support." },
  { key: "ctas", label: "Calls to action", help: "e.g. Book a tour on WhatsApp" },
  { key: "hashtags", label: "Hashtags", help: "" },
  { key: "links", label: "Links", help: "Website, booking and social links." },
];

const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

/** Company tab: the client's brand profile, which every AI feature in Cream reads first. */
export default function BrandProfile({ companyId }: { companyId: string }) {
  const [form, setForm] = useState<Editable>(EMPTY);
  const [lists, setLists] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<{ drafted_at: string | null; updated_at: string | null }>({ drafted_at: null, updated_at: null });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const apply = (p: Profile | null) => {
    const next = p ? { ...EMPTY, ...p } : EMPTY;
    setForm(next);
    setLists(Object.fromEntries(LISTS.map((l) => [l.key, (next[l.key] ?? []).join("\n")])));
    setMeta({ drafted_at: p?.drafted_at ?? null, updated_at: p?.updated_at ?? null });
    setDirty(false);
  };

  useEffect(() => {
    let alive = true;
    void supabaseClient
      .from("company_brand_profiles")
      .select("*")
      .eq("company_id", companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        apply(data as Profile | null);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [companyId]);

  async function save() {
    setBusy("save");
    setNote(null);
    const { data: auth } = await supabaseClient.auth.getUser();
    const row = {
      company_id: companyId,
      ...Object.fromEntries(TEXT.map((t) => [t.key, (form[t.key] ?? "").trim() || null])),
      ...Object.fromEntries(LISTS.map((l) => [l.key, (lists[l.key] ?? "").split("\n").map((s) => s.trim()).filter(Boolean)])),
      updated_by: auth.user?.id ?? null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabaseClient.from("company_brand_profiles").upsert(row, { onConflict: "company_id" }).select("*").single();
    setBusy(null);
    if (error) return setNote(error.message);
    apply(data as Profile);
    setNote("Saved. Cream's AI features use it from now on.");
  }

  async function draft(replace: boolean) {
    setBusy("draft");
    setNote(null);
    const { data: s } = await supabaseClient.auth.getSession();
    const res = await fetch(`/api/companies/${companyId}/brand-profile`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token ?? ""}` },
      body: JSON.stringify({ replace }),
    }).catch(() => null);
    const body = res ? ((await res.json().catch(() => ({}))) as { profile?: Profile; error?: string }) : { error: "Couldn't reach Cream." };
    setBusy(null);
    if (!res?.ok || !body.profile) return setNote(body.error ?? "Could not draft the profile.");
    apply(body.profile);
    setNote(replace ? "Claude rewrote the profile. Check every field, then save." : "Claude filled the empty fields. Check them, then save.");
  }

  if (loading) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  const empty = !meta.updated_at;
  const button = "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="max-w-4xl space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">Brand profile</h2>
            <p className="text-sm text-slate-500">Every AI feature in Cream follows this when it writes about or for this client: reports, strategies, captions and Claude.</p>
            {meta.drafted_at && <p className="mt-1 text-xs text-slate-500">Drafted by Claude {new Date(meta.drafted_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>}
          </div>
          <button type="button" disabled={!!busy} onClick={() => void draft(false)} className={button}>
            {busy === "draft" ? "Drafting…" : empty ? "Draft with Claude" : "Fill empty fields with Claude"}
          </button>
          {!empty && (
            <button type="button" disabled={!!busy} onClick={() => void draft(true)} className={button}>
              Rewrite all
            </button>
          )}
          <button type="button" disabled={!!busy || !dirty} onClick={() => void save()} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        </div>
        {note && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{note}</p>}
      </section>

      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-2">
        {TEXT.map((t) => (
          <label key={t.key} className={t.key === "naming_rules" || t.key === "tone" ? "md:col-span-2" : ""}>
            <span className="block text-sm font-semibold text-slate-900">{t.label}</span>
            <span className="mb-1.5 block text-xs text-slate-500">{t.help}</span>
            <textarea
              value={form[t.key] ?? ""}
              onChange={(e) => {
                setForm({ ...form, [t.key]: e.target.value });
                setDirty(true);
              }}
              className={`${field} min-h-[80px]`}
            />
          </label>
        ))}
        {LISTS.map((l) => (
          <label key={l.key}>
            <span className="block text-sm font-semibold text-slate-900">{l.label}</span>
            <span className="mb-1.5 block text-xs text-slate-500">{l.help ? `${l.help} One per line.` : "One per line."}</span>
            <textarea
              value={lists[l.key] ?? ""}
              onChange={(e) => {
                setLists({ ...lists, [l.key]: e.target.value });
                setDirty(true);
              }}
              className={`${field} min-h-[110px]`}
            />
          </label>
        ))}
      </section>
    </div>
  );
}
