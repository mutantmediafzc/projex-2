"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { INDUSTRIES } from "@/lib/industries";
import { COUNTRY_NAMES } from "@/lib/countries";
import { PORTAL_ROLES, type PortalCompanyProfile, type PortalPersonProfile, type PortalRole } from "@/lib/portalCompany";
import { usePortal } from "../portalData";
import { Empty, Placeholder, SectionHeader, TabBody } from "../ui";

type Tab = "company" | "people" | "team";
const TABS: { key: Tab; label: string }[] = [
  { key: "company", label: "Company" },
  { key: "people", label: "People" },
  { key: "team", label: "Your Mutant team" },
];
const SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"];

export default function PortalSettingsPage() {
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}

/** Settings: the client's company profile and people (the same records the team uses), and their Mutant team. */
function Settings() {
  const { token } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = params.get("tab");
  const tab: Tab = asked === "people" || asked === "team" ? asked : "company";
  const [state, setState] = useState<{ company: PortalCompanyProfile; people: PortalPersonProfile[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/company`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (!alive) return;
        if (ok) setState(body as { company: PortalCompanyProfile; people: PortalPersonProfile[] });
        else setError((body as { error?: string }).error ?? "Couldn't load your details.");
      })
      .catch(() => alive && setError("Couldn't load your details."));
    return () => {
      alive = false;
    };
  }, [token]);

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader title="Settings" subtitle="Your company details, your people and your Mutant team." tabs={TABS} active={tab} onTab={(t) => router.replace(t === "company" ? pathname : `${pathname}?tab=${t}`, { scroll: false })} />
      <TabBody id={tab}>
        {tab === "team" ? (
          <Team />
        ) : error ? (
          <Empty text={error} />
        ) : !state ? (
          <Placeholder cards={2} />
        ) : tab === "company" ? (
          <CompanyForm token={token} company={state.company} onSaved={(company) => setState((s) => (s ? { ...s, company } : s))} />
        ) : (
          <People token={token} people={state.people} onChange={(people) => setState((s) => (s ? { ...s, people } : s))} />
        )}
      </TabBody>
    </div>
  );
}

const inputCls = "h-11 w-full rounded-[14px] border border-[#ECEAE4] bg-white px-3.5 text-[14px] outline-none transition-colors placeholder:text-[#B8B5AD] focus:border-[#111111]";

function Field({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "md:col-span-2" : ""}`}>
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">{label}</span>
      {children}
    </label>
  );
}

/** A searchable list in the portal's style (no browser dropdown). */
function Choice({ value, options, onChange, placeholder }: { value: string; options: string[]; onChange: (v: string) => void; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open]);
  const list = useMemo(() => options.filter((o) => o.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60), [options, q]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className={`${inputCls} flex items-center justify-between text-left`}>
        <span className={value ? "" : "text-[#B8B5AD]"}>{value || placeholder}</span>
        <svg className="h-4 w-4 text-[#8F8D87]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="absolute inset-x-0 top-12 z-30 rounded-[18px] border border-[#ECEAE4] bg-white p-2 shadow-[0_18px_48px_rgba(17,17,17,0.12)]">
          {options.length > 8 && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className={`${inputCls} mb-1.5 h-10`} />}
          <div className="max-h-60 overflow-y-auto">
            {list.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => {
                  onChange(o);
                  setOpen(false);
                  setQ("");
                }}
                className={`block w-full rounded-xl px-3 py-2 text-left text-[14px] ${o === value ? "bg-[color:var(--g-d4f26a)]" : "hover:bg-[#F7F6F3]"}`}
              >
                {o}
              </button>
            ))}
            {!list.length && <p className="px-3 py-2 text-[13px] text-[#8F8D87]">No matches.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function SaveBar({ dirty, saving, note, onSave, onReset }: { dirty: boolean; saving: boolean; note: string | null; onSave: () => void; onReset: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {note && <span className="text-[13px] text-[#6B6A65]">{note}</span>}
      {dirty && (
        <button type="button" onClick={onReset} className="h-10 rounded-full border border-[#ECEAE4] bg-white px-4 text-sm font-medium hover:bg-[#F7F6F3]">
          Discard
        </button>
      )}
      <button type="button" onClick={onSave} disabled={!dirty || saving} className="h-10 rounded-full bg-[#111111] px-5 text-sm font-medium text-white disabled:opacity-40">
        {saving ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}

const card = "rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6";
const kicker = "text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]";

function CompanyForm({ token, company, onSaved }: { token: string; company: PortalCompanyProfile; onSaved: (c: PortalCompanyProfile) => void }) {
  const [draft, setDraft] = useState(company);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(company);
  const set = (k: keyof PortalCompanyProfile) => (v: string) => {
    setNote(null);
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const text = (k: keyof PortalCompanyProfile, placeholder = "") => <input value={draft[k] ?? ""} onChange={(e) => set(k)(e.target.value)} placeholder={placeholder} className={inputCls} />;

  async function save() {
    setSaving(true);
    setNote(null);
    const changes = Object.fromEntries(Object.entries(draft).filter(([k, v]) => (company as Record<string, unknown>)[k] !== v && k !== "id" && k !== "logo_url"));
    const res = await fetch(`/api/portal/${encodeURIComponent(token)}/company`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company: changes }) }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setSaving(false);
    if (!res?.ok) return setNote((body as { error?: string }).error ?? "Couldn't save. Try again.");
    onSaved(draft);
    setNote("Saved");
  }

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="mb-4 flex items-center gap-4">
          {company.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={company.logo_url} alt="" className="h-14 w-14 shrink-0 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white object-cover" />
          ) : (
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[color:var(--g-eef6e2)] text-lg font-bold">{company.name?.charAt(0)}</span>
          )}
          <div>
            <p className={kicker}>Company</p>
            <p className="text-[18px] font-semibold">{company.name}</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Company name">{text("name")}</Field>
          <Field label="Legal name">{text("legal_name", "As on your trade licence")}</Field>
          <Field label="TRN">{text("trn", "Tax registration number")}</Field>
          <Field label="Industry">
            <Choice value={draft.industry ?? ""} options={INDUSTRIES} onChange={set("industry")} placeholder="Choose an industry" />
          </Field>
          <Field label="Company size">
            <Choice value={draft.size ?? ""} options={SIZES} onChange={set("size")} placeholder="Number of people" />
          </Field>
          <Field label="Website">{text("website", "https://")}</Field>
          <Field label="Email">{text("email")}</Field>
          <Field label="Phone">{text("phone")}</Field>
        </div>
      </section>

      <section className={card}>
        <p className={`${kicker} mb-4`}>Address</p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Street address" wide>
            {text("street_address")}
          </Field>
          <Field label="City">{text("town")}</Field>
          <Field label="Postal code">{text("postal_code")}</Field>
          <Field label="Country">
            <Choice value={draft.country ?? ""} options={COUNTRY_NAMES} onChange={set("country")} placeholder="Choose a country" />
          </Field>
        </div>
      </section>

      <section className={card}>
        <p className={`${kicker} mb-4`}>Social media</p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="LinkedIn">{text("social_linkedin", "https://linkedin.com/company/…")}</Field>
          <Field label="Instagram">{text("social_instagram", "https://instagram.com/…")}</Field>
          <Field label="Facebook">{text("social_facebook")}</Field>
          <Field label="TikTok">{text("social_tiktok")}</Field>
          <Field label="YouTube">{text("social_youtube")}</Field>
          <Field label="X (Twitter)">{text("social_twitter")}</Field>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} note={note} onSave={() => void save()} onReset={() => setDraft(company)} />
    </div>
  );
}

const blankPerson: Omit<PortalPersonProfile, "id"> & { id?: string } = { first_name: "", last_name: "", job_title: "", email: "", phone: "", mobile: "", country: "", is_primary: false, avatar_url: null, portal_roles: [] };

function People({ token, people, onChange }: { token: string; people: PortalPersonProfile[]; onChange: (p: PortalPersonProfile[]) => void }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button type="button" onClick={() => setEditing("new")} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white">
          <span className="text-lg leading-none">+</span> Add person
        </button>
      </div>
      {editing === "new" && <PersonForm token={token} person={blankPerson} onDone={(list) => (list && onChange(list), setEditing(null))} />}
      {!people.length && editing !== "new" && <Empty text="No people yet. Add the people we work with at your company." />}
      {people.map((p, i) =>
        editing === p.id ? (
          <PersonForm key={p.id} token={token} person={p} onDone={(list) => (list && onChange(list), setEditing(null))} />
        ) : (
          <div key={p.id} className="portal-rise flex items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4" style={{ "--rise-delay": `${i * 50}ms` } as React.CSSProperties}>
            <Avatar token={token} person={p} onUploaded={(url) => onChange(people.map((x) => (x.id === p.id ? { ...x, avatar_url: url } : x)))} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[16px] font-semibold">
                {p.first_name} {p.last_name}
                {PORTAL_ROLES.filter((r) => p.portal_roles.includes(r.key) || (r.key === "main" && p.is_primary && !p.portal_roles.length)).map((r) => (
                  <span key={r.key} className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${r.key === "main" ? "bg-[color:var(--g-d4f26a)]" : r.key === "finance" ? "bg-[#FDF0E3] text-[#B4600F]" : "bg-[#F1F0EC] text-[#55544F]"}`}>
                    {r.label}
                  </span>
                ))}
              </p>
              <p className="truncate text-[13px] text-[#6B6A65]">{p.job_title || "No job title yet"}</p>
              <p className="truncate text-[12px] text-[#8F8D87]">{[p.email, p.mobile || p.phone].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" onClick={() => setEditing(p.id)} className="flex h-9 shrink-0 items-center rounded-full border border-[#ECEAE4] px-4 text-[13px] font-medium hover:bg-[#F7F6F3]">
              Edit
            </button>
          </div>
        ),
      )}
    </div>
  );
}

/** A person's photo; tap to choose a new one, which is cropped square, shrunk to 100x100 and saved as WebP. */
function Avatar({ token, person, onUploaded }: { token: string; person: PortalPersonProfile; onUploaded: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(file: File) {
    setBusy(true);
    setErr(null);
    try {
      const bitmap = await createImageBitmap(file);
      const side = Math.min(bitmap.width, bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 100;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 100, 100);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
      if (!blob || blob.type !== "image/webp") throw new Error("This browser can't make WebP images.");
      const form = new FormData();
      form.append("file", blob, "avatar.webp");
      const res = await fetch(`/api/portal/${encodeURIComponent(token)}/company/avatar?person=${person.id}`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error ?? "Couldn't upload the photo.");
      onUploaded(body.url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't upload the photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0 text-center">
      <button type="button" onClick={() => input.current?.click()} title="Change photo" className="group relative block h-14 w-14 overflow-hidden rounded-full bg-[#F4F3EF]">
        {person.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.avatar_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[18px] font-semibold text-[#55544F]">{person.first_name?.charAt(0)}</span>
        )}
        <span className={`absolute inset-0 flex items-center justify-center bg-[#111111]/45 text-white transition-opacity ${busy ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
          {busy ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          )}
        </span>
      </button>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
      {err && <p className="mt-1 max-w-[8rem] text-[11px] text-[#B3261E]">{err}</p>}
    </div>
  );
}

function PersonForm({ token, person, onDone }: { token: string; person: Omit<PortalPersonProfile, "id"> & { id?: string }; onDone: (people: PortalPersonProfile[] | null) => void }) {
  const [draft, setDraft] = useState(person);
  const [roles, setRoles] = useState<PortalRole[]>(person.portal_roles.length ? person.portal_roles : person.is_primary ? ["main"] : []);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const toggleRole = (r: PortalRole) => setRoles((list) => (list.includes(r) ? list.filter((x) => x !== r) : [...list, r]));
  const field = (k: "first_name" | "last_name" | "job_title" | "email" | "phone" | "mobile", label: string) => (
    <Field label={label}>
      <input value={draft[k] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} className={inputCls} />
    </Field>
  );
  async function save() {
    setSaving(true);
    setNote(null);
    const res = await fetch(`/api/portal/${encodeURIComponent(token)}/company`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ person: { id: person.id, first_name: draft.first_name, last_name: draft.last_name, job_title: draft.job_title, email: draft.email, phone: draft.phone, mobile: draft.mobile, country: draft.country, roles } }),
    }).catch(() => null);
    const body = (res ? await res.json().catch(() => ({})) : {}) as { people?: PortalPersonProfile[]; error?: string };
    setSaving(false);
    if (!res?.ok) return setNote(body.error ?? "Couldn't save. Try again.");
    onDone(body.people ?? null);
  }
  return (
    <section className={card}>
      <p className={`${kicker} mb-4`}>{person.id ? "Edit person" : "New person"}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {field("first_name", "First name")}
        {field("last_name", "Last name")}
        {field("job_title", "Job title")}
        {field("email", "Email")}
        {field("mobile", "Mobile")}
        {field("phone", "Phone")}
        <Field label="Country">
          <Choice value={draft.country ?? ""} options={COUNTRY_NAMES} onChange={(v) => setDraft((d) => ({ ...d, country: v }))} placeholder="Choose a country" />
        </Field>
      </div>
      <div className="mt-5">
        <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Role</span>
        <div className="grid gap-2 md:grid-cols-3">
          {PORTAL_ROLES.map((r) => {
            const on = roles.includes(r.key);
            return (
              <button
                key={r.key}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggleRole(r.key)}
                className={`flex items-start gap-3 rounded-[16px] border px-4 py-3 text-left transition-colors ${on ? "border-[#111111] bg-[#F7F6F3]" : "border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}
              >
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-2 ${on ? "border-[#111111] bg-[#111111] text-[color:var(--g-d4f26a)]" : "border-[#CFCCC5]"}`}>
                  {on && (
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
                <span>
                  <span className="block text-[14px] font-semibold">{r.label}</span>
                  <span className="block text-[12px] text-[#6B6A65]">{r.note}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
        {note && <span className="text-[13px] text-[#B3261E]">{note}</span>}
        <button type="button" onClick={() => onDone(null)} className="h-10 rounded-full border border-[#ECEAE4] bg-white px-4 text-sm font-medium hover:bg-[#F7F6F3]">
          Cancel
        </button>
        <button type="button" onClick={() => void save()} disabled={saving} className="h-10 rounded-full bg-[#111111] px-5 text-sm font-medium text-white disabled:opacity-40">
          {saving ? "Saving…" : person.id ? "Save" : "Add person"}
        </button>
      </div>
    </section>
  );
}

function TeamRow({ p, role }: { p: { name: string; avatar: string | null; email: string | null }; role: string }) {
  return (
    <div className="flex items-center gap-3 py-3">
      {p.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.avatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] font-semibold">{p.name.charAt(0)}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{p.name}</p>
        <p className="truncate text-[12px] text-[#8F8D87]">{role}</p>
      </div>
      {p.email && (
        <a href={`mailto:${p.email}`} className="flex h-9 shrink-0 items-center rounded-full border border-[#ECEAE4] px-4 text-[13px] font-medium hover:bg-[#F7F6F3]">
          Email
        </a>
      )}
    </div>
  );
}

/** The account manager first, then the people on each service the client has. */
function Team() {
  const { data } = usePortal();
  const team = data?.team ?? [];
  const services = data?.serviceTeams ?? [];
  if (!team.length && !services.length) return <Empty text="Your Mutant team will appear here." />;
  return (
    <div className="space-y-4">
      {team.length > 0 && (
        <section className={card}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Account management</p>
          <div className="mt-1 divide-y divide-[#F1F0EC]">
            {team.map((p) => (
              <TeamRow key={p.name} p={p} role={p.title ?? "Account manager"} />
            ))}
          </div>
        </section>
      )}
      {services.map((group) => (
        <section key={group.service} className={card}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">{group.label}</p>
          <div className="mt-1 divide-y divide-[#F1F0EC]">
            {group.people.map((p) => (
              <TeamRow key={p.name} p={p} role={p.role} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
