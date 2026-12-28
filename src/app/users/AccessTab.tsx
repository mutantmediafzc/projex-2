"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { NAV_GROUPS, type NavLink } from "@/lib/navConfig";
import { accessMap, defaultAllowed, isLockedPage, type AccessMap, type AccessRow } from "@/lib/accessMatrix";
import { ROLE_LABEL, type AppRole } from "@/lib/userRoleAccess";
import { refreshAccess } from "@/components/access/useAccess";

const COLUMNS: AppRole[] = ["staff", "admin", "super_admin", "owner"];

/**
 * User Management > Access: tick which roles can open each page. Saves as you tick.
 * Super Admins change Staff and Admin; Owners also change Super Admin. Owners always have every page.
 */
export default function AccessTab({ viewerRole }: { viewerRole: AppRole }) {
  const [map, setMap] = useState<AccessMap>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("role_access")
      .select("page, role, allowed")
      .then(({ data }) => {
        if (!alive) return;
        setMap(accessMap((data ?? []) as AccessRow[]));
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const value = (link: NavLink, role: AppRole) => (role === "owner" ? true : map.get(`${link.href}|${role}`) ?? defaultAllowed(link, role));
  const editable = (link: NavLink, role: AppRole) =>
    role !== "owner" && !isLockedPage(link.href) && (role !== "super_admin" || viewerRole === "owner");

  async function toggle(link: NavLink, role: AppRole) {
    const key = `${link.href}|${role}`;
    const next = !value(link, role);
    setBusy(key);
    setNote(null);
    setMap((m) => new Map(m).set(key, next));
    try {
      const { data } = await supabaseClient.auth.getSession();
      const res = await fetch("/api/access", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ page: link.href, role, allowed: next }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't save.");
      refreshAccess();
      setNote({ tone: "ok", text: `${ROLE_LABEL[role]} ${next ? "can now open" : "can no longer open"} ${link.label}.` });
    } catch (error) {
      setMap((m) => new Map(m).set(key, !next));
      setNote({ tone: "error", text: error instanceof Error ? error.message : "Couldn't save." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Who can open each page</h2>
        <p className="mt-1 text-sm text-slate-500">
          Ticks save straight away and change the sidebar for everyone with that role. Owners always have every page, salaries included.
          {viewerRole === "owner" ? " As an Owner you can also change Super Admin." : " Only Owners can change Super Admin."}
        </p>
        {note && <p className={`mt-2 text-sm ${note.tone === "ok" ? "text-brand-olive" : "text-rose-600"}`}>{note.text}</p>}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Page</th>
              {COLUMNS.map((role) => (
                <th key={role} className="w-28 px-3 py-3 text-center font-semibold">
                  {ROLE_LABEL[role]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {NAV_GROUPS.map((group) => (
              <GroupRows key={group.id} label={group.label}>
                {group.items.map((link) => (
                  <tr key={link.href} className="border-t border-slate-100">
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-slate-900">{link.label}</span>
                      {link.ownerOnly && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Salaries</span>}
                      {isLockedPage(link.href) && <span className="ml-2 text-[11px] text-slate-400">Always open</span>}
                    </td>
                    {COLUMNS.map((role) => {
                      const on = value(link, role);
                      const canEdit = loaded && editable(link, role);
                      const key = `${link.href}|${role}`;
                      return (
                        <td key={role} className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            aria-label={`${ROLE_LABEL[role]} can open ${link.label}`}
                            disabled={!canEdit || busy === key}
                            onClick={() => void toggle(link, role)}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                              on ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white"
                            } ${canEdit ? "hover:border-brand-olive" : "cursor-not-allowed opacity-50"}`}
                          >
                            {on && (
                              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                                <path d="m5 12 5 5L20 7" />
                              </svg>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </GroupRows>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GroupRows({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="border-t border-slate-200 bg-brand-cream/50">
        <td colSpan={COLUMNS.length + 1} className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </td>
      </tr>
      {children}
    </>
  );
}
