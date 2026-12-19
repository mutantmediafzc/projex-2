"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";

const DISMISS_KEY = "cream.profilePrompt.dismissedOn";

type Missing = { key: string; label: string }[];

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

/**
 * Asks signed-in staff to complete their Directory details (job title, mobile, LinkedIn).
 * "Later" hides it until the next day; it stops once everything is filled in.
 */
export default function ProfilePrompt() {
  const pathname = usePathname();
  const router = useRouter();
  const [missing, setMissing] = useState<Missing>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (pathname.startsWith("/profile")) return;
    let cancelled = false;
    (async () => {
      try {
        if (localStorage.getItem(DISMISS_KEY) === today()) return;
      } catch { /* storage unavailable: still ask */ }
      const { data } = await supabaseClient.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/profile", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
      const json = res?.ok ? await res.json().catch(() => null) : null;
      const profile = json?.profile;
      if (cancelled || !profile) return;
      const gaps: Missing = [];
      if (!profile.job_title) gaps.push({ key: "job_title", label: "Job title" });
      if (!profile.mobile) gaps.push({ key: "mobile", label: "Mobile number" });
      if (!profile.linkedin_url) gaps.push({ key: "linkedin_url", label: "LinkedIn profile" });
      setMissing(gaps);
      setOpen(gaps.length > 0);
    })();
    return () => { cancelled = true; };
  }, [pathname]);

  function later() {
    try { localStorage.setItem(DISMISS_KEY, today()); } catch { /* ignore */ }
    setOpen(false);
  }

  if (!open || pathname.startsWith("/profile") || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="profile-prompt-title">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="profile-prompt-title" className="text-lg font-semibold text-slate-900">Complete your profile</h2>
        <p className="mt-1 text-sm text-slate-600">
          The team Directory shows how to reach everyone. Please add what&apos;s missing from yours:
        </p>
        <ul className="mt-4 space-y-2">
          {missing.map((item) => (
            <li key={item.key} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-olive" aria-hidden />
              {item.label}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={later} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Later
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              router.push("/profile?tab=profile&edit=1");
            }}
            className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            Open my profile
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
