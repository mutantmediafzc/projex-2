"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { EQUIPMENT_LABELS, EQUIPMENT_NOUNS, EQUIPMENT_TYPES, type EquipmentItem, type EquipmentRequest, type EquipmentType } from "@/lib/equipment";

type Tab = "mine" | "all" | "requests";
type Person = { id: string; full_name: string | null };
type FormState = {
  id?: string;
  requestId?: string;
  itemType: EquipmentType;
  userId: string;
  name: string;
  serialNumber: string;
  phoneNumber: string;
  issuedOn: string;
  notes: string;
};

// Same look as the Holiday Tracker and Document Request.
const TAB = "-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors";
const TAB_ON = "border-brand-olive text-brand-olive";
const TAB_OFF = "border-transparent text-slate-500 hover:text-slate-800";
const LABEL = "mb-1.5 block text-sm font-semibold text-slate-900";
const FIELD = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
const PILL = "rounded-full border px-3 py-1 text-xs font-semibold transition-colors";
const PILL_ON = "border-brand-olive bg-brand-olive text-white";
const PILL_OFF = "border-slate-300 bg-white text-slate-700 hover:border-slate-400";
const SMALL_BUTTON = "rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50";

const TYPE_ICONS: Record<EquipmentType, string[]> = {
  laptop: ["M4 5h16a1 1 0 0 1 1 1v10H3V6a1 1 0 0 1 1-1z", "M1 19h22"],
  mobile: ["M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M11 18h2"],
  sim: ["M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M8 12h8v6H8z", "M12 12v6"],
};

const PLURAL: Record<EquipmentType, string> = { laptop: "Laptops", mobile: "Mobiles", sim: "SIM cards" };

const REQUEST_STATUS: Record<EquipmentRequest["status"], { label: string; style: string }> = {
  pending: { label: "Pending", style: "bg-amber-100 text-amber-700" },
  issued: { label: "Issued", style: "bg-emerald-100 text-emerald-700" },
  rejected: { label: "Rejected", style: "bg-rose-100 text-rose-700" },
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

async function authedFetch(input: string, init: RequestInit = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(input, { ...init, headers });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Something went wrong.");
  return result;
}

function Icon({ paths, className = "h-4 w-4" }: { paths: string[]; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

function TypeBadge({ type }: { type: EquipmentType }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-brand-olive" title={EQUIPMENT_LABELS[type]}>
      <Icon paths={TYPE_ICONS[type]} className="h-5 w-5" />
    </span>
  );
}

function emptyForm(): FormState {
  return { itemType: "laptop", userId: "", name: "", serialNumber: "", phoneNumber: "", issuedOn: today(), notes: "" };
}

function EquipmentPageContent() {
  const [tab, setTab] = useUrlParam<Tab>("tab", "mine", ["mine", "all", "requests"]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [myItems, setMyItems] = useState<EquipmentItem[]>([]);
  const [myRequests, setMyRequests] = useState<EquipmentRequest[]>([]);
  const [allItems, setAllItems] = useState<EquipmentItem[]>([]);
  const [allRequests, setAllRequests] = useState<EquipmentRequest[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Request form
  const [requestType, setRequestType] = useState<EquipmentType>("laptop");
  const [requestReason, setRequestReason] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  // Admin views
  const [typeFilter, setTypeFilter] = useState<EquipmentType | "all">("all");
  const [showReturned, setShowReturned] = useState(false);
  const [search, setSearch] = useState("");
  const [requestFilter, setRequestFilter] = useState<EquipmentRequest["status"]>("pending");
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<{ id: string; reason: string } | null>(null);

  const loadMine = useCallback(async () => {
    const [items, requests] = await Promise.all([authedFetch("/api/equipment"), authedFetch("/api/equipment/requests")]);
    setMyItems(items.items ?? []);
    setMyRequests(requests.requests ?? []);
    setIsAdmin(items.isAdmin === true);
    return items.isAdmin === true;
  }, []);

  const loadAll = useCallback(async () => {
    const [items, requests, staff] = await Promise.all([
      authedFetch("/api/equipment?scope=all"),
      authedFetch("/api/equipment/requests?scope=all"),
      supabaseClient.from("users").select("id, full_name").eq("is_active", true).order("full_name"),
    ]);
    setAllItems(items.items ?? []);
    setAllRequests(requests.requests ?? []);
    setPeople(((staff.data ?? []) as Person[]).filter((person) => person.full_name));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const admin = await loadMine();
        if (admin) await loadAll();
      } catch (error) {
        if (!cancelled) setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not load equipment." });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadMine, loadAll]);

  const visibleTab: Tab = isAdmin ? tab : "mine";
  const pendingCount = allRequests.filter((request) => request.status === "pending").length;

  async function refresh() {
    await loadMine();
    if (isAdmin) await loadAll();
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittingRequest(true);
    setMessage(null);
    try {
      await authedFetch("/api/equipment/requests", { method: "POST", body: JSON.stringify({ itemType: requestType, reason: requestReason }) });
      setRequestReason("");
      setMessage({ type: "success", text: "Your request has been sent." });
      await refresh();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not send the request." });
    } finally {
      setSubmittingRequest(false);
    }
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setMessage(null);
    try {
      const body = {
        id: form.id,
        requestId: form.requestId,
        itemType: form.itemType,
        userId: form.userId,
        name: form.name,
        serialNumber: form.serialNumber,
        phoneNumber: form.itemType === "laptop" ? "" : form.phoneNumber,
        issuedOn: form.issuedOn,
        notes: form.notes,
      };
      await authedFetch("/api/equipment", { method: form.id ? "PATCH" : "POST", body: JSON.stringify(body) });
      setMessage({ type: "success", text: form.id ? "Equipment updated." : form.requestId ? "Equipment issued and the request closed." : "Equipment issued." });
      setForm(null);
      await refresh();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not save." });
    } finally {
      setSaving(false);
    }
  }

  async function itemAction(item: EquipmentItem, action: "return" | "reissue" | "delete") {
    setBusyId(item.id);
    setMessage(null);
    try {
      if (action === "delete") {
        await authedFetch(`/api/equipment?id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
        setConfirmDelete(null);
      } else {
        await authedFetch("/api/equipment", { method: "PATCH", body: JSON.stringify({ id: item.id, action }) });
      }
      await refresh();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not update." });
    } finally {
      setBusyId(null);
    }
  }

  async function rejectRequest() {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    setMessage(null);
    try {
      await authedFetch("/api/equipment/requests", { method: "PATCH", body: JSON.stringify({ id: rejecting.id, status: "rejected", reviewNotes: rejecting.reason }) });
      setRejecting(null);
      setMessage({ type: "success", text: "Request rejected. They have been notified." });
      await refresh();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not reject." });
    } finally {
      setBusyId(null);
    }
  }

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allItems
      .filter((item) => (showReturned ? item.status === "returned" : item.status === "issued"))
      .filter((item) => typeFilter === "all" || item.item_type === typeFilter)
      .filter((item) => !query || [item.user?.full_name, item.name, item.serial_number, item.phone_number].some((value) => value?.toLowerCase().includes(query)))
      .sort((a, b) => (a.user?.full_name ?? "").localeCompare(b.user?.full_name ?? "") || a.item_type.localeCompare(b.item_type));
  }, [allItems, search, showReturned, typeFilter]);

  const issuedCounts = useMemo(() => {
    const counts: Record<EquipmentType, number> = { laptop: 0, mobile: 0, sim: 0 };
    allItems.filter((item) => item.status === "issued").forEach((item) => { counts[item.item_type] += 1; });
    return counts;
  }, [allItems]);

  const messageBox = message && (
    <div className={`rounded-lg px-3 py-2 text-sm ${message.type === "success" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} role="status">
      {message.text}
    </div>
  );

  // A pop-up (a bottom sheet on phones), so whoever approves and issues always sees the serial number field,
  // wherever on the page they pressed Issue.
  const itemForm = form && (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#111111]/40 p-4" onClick={(event) => event.target === event.currentTarget && setForm(null)}>
    <form onSubmit={saveItem} className="max-h-[calc(100vh-32px)] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">{form.id ? "Edit equipment" : form.requestId ? "Issue equipment for this request" : "Issue equipment"}</h2>
        <button type="button" aria-label="Close" onClick={() => setForm(null)} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>Type</span>
          <select value={form.itemType} onChange={(event) => setForm({ ...form, itemType: event.target.value as EquipmentType })} className={FIELD}>
            {EQUIPMENT_TYPES.map((type) => <option key={type} value={type}>{EQUIPMENT_LABELS[type]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>Issued to</span>
          <select value={form.userId} onChange={(event) => setForm({ ...form, userId: event.target.value })} required className={FIELD}>
            <option value="">Choose a team member</option>
            {people.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>{form.itemType === "sim" ? "Network and plan" : "Make and model"}</span>
          <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required placeholder={form.itemType === "laptop" ? "e.g. MacBook Pro 14-inch M3" : form.itemType === "mobile" ? "e.g. iPhone 15, 128 GB" : "e.g. du Business, 20 GB"} className={FIELD} />
        </label>
        <label className="block">
          <span className={LABEL}>{form.itemType === "laptop" ? "Serial number" : form.itemType === "mobile" ? "IMEI" : "SIM number (ICCID)"}</span>
          <input
            value={form.serialNumber}
            onChange={(event) => setForm({ ...form, serialNumber: event.target.value })}
            placeholder={form.itemType === "laptop" ? "On the underside or in About This Mac" : form.itemType === "mobile" ? "Dial *#06# to see it" : "Printed on the SIM card"}
            autoComplete="off"
            className={FIELD}
          />
        </label>
        {form.itemType !== "laptop" && (
          <label className="block">
            <span className={LABEL}>Phone number <span className="font-normal text-slate-500">(optional)</span></span>
            <input value={form.phoneNumber} onChange={(event) => setForm({ ...form, phoneNumber: event.target.value })} placeholder="e.g. 050 123 4567" className={FIELD} />
          </label>
        )}
        <label className="block">
          <span className={LABEL}>Issued on</span>
          <input type="date" value={form.issuedOn} onChange={(event) => setForm({ ...form, issuedOn: event.target.value })} required className={FIELD} />
        </label>
        <label className="block sm:col-span-2">
          <span className={LABEL}>Notes <span className="font-normal text-slate-500">(optional)</span></span>
          <input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="e.g. with charger and case" className={FIELD} />
        </label>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={() => setForm(null)} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
        <button type="submit" disabled={saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {saving ? "Saving..." : form.id ? "Save" : "Issue"}
        </button>
      </div>
    </form>
    </div>
  );

  const issuedToMe = myItems.filter((item) => item.status === "issued");
  const returnedByMe = myItems.filter((item) => item.status === "returned");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Equipment</h1>
          <p className="mt-1 text-sm text-slate-500">Laptops, mobiles and SIM cards issued to you, and requests for new ones.</p>
        </div>
        {visibleTab === "all" && !form && (
          <button type="button" onClick={() => setForm(emptyForm())} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90">
            + Issue equipment
          </button>
        )}
      </div>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 scrollbar-hide" role="tablist" aria-label="Equipment">
        <button type="button" role="tab" aria-selected={visibleTab === "mine"} onClick={() => { setTab("mine"); setForm(null); }} className={`${TAB} ${visibleTab === "mine" ? TAB_ON : TAB_OFF}`}>
          <Icon paths={["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"]} />
          My equipment
        </button>
        {isAdmin && (
          <>
            <button type="button" role="tab" aria-selected={visibleTab === "all"} onClick={() => { setTab("all"); setForm(null); }} className={`${TAB} ${visibleTab === "all" ? TAB_ON : TAB_OFF}`}>
              <Icon paths={TYPE_ICONS.laptop} />
              All equipment
            </button>
            <button type="button" role="tab" aria-selected={visibleTab === "requests"} onClick={() => { setTab("requests"); setForm(null); }} className={`${TAB} ${visibleTab === "requests" ? TAB_ON : TAB_OFF}`}>
              <Icon paths={["m9 11 3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"]} />
              Requests
              {pendingCount > 0 && <span className="rounded-full bg-brand-olive px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">{pendingCount}</span>}
            </button>
          </>
        )}
      </div>

      {messageBox}

      {loading ? (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">Loading equipment...</div>
      ) : visibleTab === "mine" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-semibold text-slate-900">Issued to you</h2>
            {issuedToMe.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">No equipment issued to you yet.</div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {issuedToMe.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <TypeBadge type={item.item_type} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500">
                        {EQUIPMENT_LABELS[item.item_type]}
                        {item.serial_number ? ` • ${item.item_type === "mobile" ? "IMEI" : item.item_type === "sim" ? "SIM" : "S/N"} ${item.serial_number}` : ""}
                        {item.phone_number ? ` • ${item.phone_number}` : ""}
                      </p>
                      {item.notes && <p className="mt-0.5 text-xs text-slate-500">{item.notes}</p>}
                    </div>
                    <p className="shrink-0 text-xs text-slate-500">Issued {formatDate(item.issued_on)}</p>
                  </div>
                ))}
              </div>
            )}
            {returnedByMe.length > 0 && (
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Returned: {returnedByMe.map((item) => `${item.name} (${formatDate(item.returned_on)})`).join(", ")}
              </p>
            )}
          </section>

          <div className="space-y-4">
            <form onSubmit={submitRequest} className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900">Request equipment</h2>
              <label className="mt-4 block">
                <span className={LABEL}>What do you need?</span>
                <select value={requestType} onChange={(event) => setRequestType(event.target.value as EquipmentType)} className={FIELD}>
                  {EQUIPMENT_TYPES.map((type) => <option key={type} value={type}>{EQUIPMENT_LABELS[type]}</option>)}
                </select>
              </label>
              <label className="mt-4 block">
                <span className={LABEL}>What is it for?</span>
                <textarea
                  value={requestReason}
                  onChange={(event) => setRequestReason(event.target.value)}
                  required
                  rows={3}
                  maxLength={500}
                  placeholder="e.g. My laptop battery no longer holds a charge"
                  className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                />
              </label>
              <div className="mt-4 flex justify-end">
                <button type="submit" disabled={submittingRequest} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {submittingRequest ? "Sending..." : "Submit request"}
                </button>
              </div>
            </form>

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-semibold text-slate-900">My requests</h2>
              {myRequests.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">No equipment requests yet.</div>
              ) : (
                <div className="mt-4 space-y-3">
                  {myRequests.map((request) => (
                    <article key={request.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">{EQUIPMENT_LABELS[request.item_type]}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{request.reason}</p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${REQUEST_STATUS[request.status].style}`}>{REQUEST_STATUS[request.status].label}</span>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">Requested {formatDate(request.created_at)}</p>
                      {request.status === "rejected" && request.review_notes && (
                        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700"><span className="font-semibold">Reason:</span> {request.review_notes}</p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : visibleTab === "all" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {EQUIPMENT_TYPES.map((type) => (
              <div key={type} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <TypeBadge type={type} />
                <div>
                  <p className="text-xl font-semibold text-slate-900">{issuedCounts[type]}</p>
                  <p className="text-xs text-slate-500">{PLURAL[type]} issued</p>
                </div>
              </div>
            ))}
          </div>

          {itemForm}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(["all", ...EQUIPMENT_TYPES] as const).map((type) => (
                <button key={type} type="button" onClick={() => setTypeFilter(type)} className={`${PILL} ${typeFilter === type ? PILL_ON : PILL_OFF}`}>
                  {type === "all" ? "All" : PLURAL[type]}
                </button>
              ))}
              <button type="button" onClick={() => setShowReturned((value) => !value)} className={`${PILL} ${showReturned ? PILL_ON : PILL_OFF}`}>
                Returned
              </button>
            </div>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff, model, serial or number" className="h-9 w-full rounded-full border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none sm:w-72" />
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            {filteredItems.length === 0 ? (
              <div className="flex h-40 items-center justify-center text-sm text-slate-500">{showReturned ? "No returned equipment." : "No equipment issued yet. Use + Issue equipment to add the first one."}</div>
            ) : (
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Staff</th>
                    <th className="px-3 py-3 font-semibold">Item</th>
                    <th className="px-3 py-3 font-semibold">Serial / IMEI / SIM</th>
                    <th className="px-3 py-3 font-semibold">Number</th>
                    <th className="px-3 py-3 font-semibold">{showReturned ? "Returned" : "Issued"}</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-medium text-slate-900">{item.user?.full_name ?? "Unassigned"}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-brand-olive"><Icon paths={TYPE_ICONS[item.item_type]} className="h-3.5 w-3.5" /></span>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">{item.name}</p>
                            <p className="text-xs text-slate-500">{EQUIPMENT_LABELS[item.item_type]}{item.notes ? ` • ${item.notes}` : ""}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{item.serial_number || "—"}</td>
                      <td className="px-3 py-3 text-slate-600">{item.phone_number || "—"}</td>
                      <td className="px-3 py-3 text-slate-600">{formatDate(showReturned ? item.returned_on : item.issued_on)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          {confirmDelete === item.id ? (
                            <>
                              <button type="button" onClick={() => setConfirmDelete(null)} className={SMALL_BUTTON}>Keep</button>
                              <button type="button" disabled={busyId === item.id} onClick={() => void itemAction(item, "delete")} className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">Delete</button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setForm({ id: item.id, itemType: item.item_type, userId: item.user_id ?? "", name: item.name, serialNumber: item.serial_number ?? "", phoneNumber: item.phone_number ?? "", issuedOn: item.issued_on ?? today(), notes: item.notes ?? "" })}
                                className={SMALL_BUTTON}
                              >
                                Edit
                              </button>
                              <button type="button" disabled={busyId === item.id} onClick={() => void itemAction(item, item.status === "issued" ? "return" : "reissue")} className={SMALL_BUTTON}>
                                {item.status === "issued" ? "Mark returned" : "Undo return"}
                              </button>
                              <button type="button" onClick={() => setConfirmDelete(item.id)} className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50">Delete</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {itemForm}
          <div className="flex flex-wrap gap-2">
            {(["pending", "issued", "rejected"] as const).map((status) => (
              <button key={status} type="button" onClick={() => setRequestFilter(status)} className={`${PILL} ${requestFilter === status ? PILL_ON : PILL_OFF}`}>
                {REQUEST_STATUS[status].label}
                <span className={`ml-1 ${requestFilter === status ? "text-white/70" : "text-slate-400"}`}>{allRequests.filter((request) => request.status === status).length}</span>
              </button>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {allRequests.filter((request) => request.status === requestFilter).length === 0 ? (
              <div className="flex h-40 items-center justify-center text-sm text-slate-500">No {REQUEST_STATUS[requestFilter].label.toLowerCase()} equipment requests.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {allRequests.filter((request) => request.status === requestFilter).map((request) => (
                  <div key={request.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <TypeBadge type={request.item_type} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {request.user?.full_name ?? "Team member"} <span className="font-normal text-slate-500">asked for a {EQUIPMENT_NOUNS[request.item_type]}</span>
                          </p>
                          <p className="mt-0.5 text-sm text-slate-600">{request.reason}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            Requested {formatDate(request.created_at)}
                            {request.reviewed_at ? ` • ${REQUEST_STATUS[request.status].label} ${formatDate(request.reviewed_at)}` : ""}
                          </p>
                          {request.status === "rejected" && request.review_notes && <p className="mt-1 text-xs text-rose-600"><span className="font-semibold">Reason:</span> {request.review_notes}</p>}
                        </div>
                      </div>
                      {request.status === "pending" && (
                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() => setForm({ ...emptyForm(), requestId: request.id, itemType: request.item_type, userId: request.user_id })}
                            className="rounded-full bg-brand-olive px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                          >
                            Issue
                          </button>
                          <button type="button" onClick={() => setRejecting({ id: request.id, reason: "" })} className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50">
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                    {rejecting?.id === request.id && (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                        <label className="block">
                          <span className={LABEL}>Reason for rejecting</span>
                          <textarea
                            value={rejecting.reason}
                            onChange={(event) => setRejecting({ id: request.id, reason: event.target.value })}
                            rows={2}
                            maxLength={500}
                            className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                          />
                        </label>
                        <div className="mt-2 flex justify-end gap-2">
                          <button type="button" onClick={() => setRejecting(null)} className={SMALL_BUTTON}>Cancel</button>
                          <button type="button" disabled={!rejecting.reason.trim() || busyId === request.id} onClick={() => void rejectRequest()} className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                            Reject request
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EquipmentPage() {
  return (
    <Suspense fallback={<div className="min-h-[30vh]" />}>
      <EquipmentPageContent />
    </Suspense>
  );
}
