"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";

interface CurrentUserInfo {
  fullName: string;
  displayName: string;
  email: string | null;
  initials: string;
  avatarUrl: string | null;
}

export default function HeaderUser() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<CurrentUserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadUser() {
      const { data } = await supabaseClient.auth.getUser();
      if (!isMounted) return;

      const user = data.user;
      if (!user) {
        setUserInfo(null);
        setLoading(false);
        return;
      }

      const meta = (user.user_metadata || {}) as Record<string, unknown>;
      const firstName = (meta["first_name"] as string) || "";
      const lastName = (meta["last_name"] as string) || "";

      // Avatar and name from the users table first, then auth metadata.
      let avatarUrl = (meta["avatar_url"] as string) || null;
      let dbName: string | null = null;
      try {
        const { data: dbUser } = await supabaseClient.from("users").select("avatar_url, full_name").eq("id", user.id).single();
        if (dbUser?.avatar_url) avatarUrl = dbUser.avatar_url;
        if (dbUser?.full_name) dbName = dbUser.full_name;
      } catch {}
      if (!isMounted) return;

      const fullName = dbName || [firstName, lastName].filter(Boolean).join(" ") || (user.email ?? "User");
      const displayName = firstName || fullName.split(" ")[0] || fullName;
      const parts = fullName.split(" ");
      const initials = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();

      setUserInfo({ fullName, displayName, email: user.email ?? null, initials: initials || "U", avatarUrl });
      setLoading(false);
    }

    void loadUser();
    return () => {
      isMounted = false;
    };
  }, []);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setSigningOut(true);
    await supabaseClient.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (loading || !userInfo) {
    return (
      <div className="flex h-9 items-center gap-2 rounded-xl border border-brand-hairline bg-white px-1.5 sm:h-10 sm:pr-3">
        <div className="h-7 w-7 animate-pulse rounded-lg bg-slate-200" />
        <div className="hidden h-3 w-12 animate-pulse rounded bg-slate-200 md:block" />
      </div>
    );
  }

  const avatar = (size: string) => (
    <span className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full bg-[color:var(--g-eef6e2)] text-[11px] font-bold text-[color:var(--g-3b6e1f)]`}>
      {userInfo.avatarUrl ? (
        <Image src={userInfo.avatarUrl} alt={userInfo.fullName} width={40} height={40} className="h-full w-full object-cover" />
      ) : (
        <span>{userInfo.initials}</span>
      )}
    </span>
  );

  const itemClass = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-brand-cream hover:text-slate-900";

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex h-10 items-center gap-2 rounded-full border bg-white pl-1 pr-2 transition-colors sm:pr-3 ${
          open ? "border-[#DCD9D2]" : "border-[#ECEAE4] hover:bg-[#F7F6F3]"
        }`}
      >
        {avatar("h-8 w-8")}
        <span className="hidden max-w-[140px] truncate text-sm font-semibold text-slate-900 md:block">{userInfo.displayName}</span>
        <svg className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-full z-[10000] mt-2 w-64 rounded-xl border border-brand-hairline bg-white p-1.5 shadow-xl">
          <div className="flex items-center gap-3 px-3 py-2.5">
            {avatar("h-10 w-10")}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{userInfo.fullName}</p>
              {userInfo.email && <p className="truncate text-xs text-slate-500">{userInfo.email}</p>}
            </div>
          </div>
          <div className="my-1 border-t border-brand-hairline" />
          <Link href="/profile" role="menuitem" onClick={() => setOpen(false)} className={itemClass}>
            <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
            Profile
          </Link>
          <Link href="/profile?tab=profile" role="menuitem" onClick={() => setOpen(false)} className={itemClass}>
            <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
            Settings
          </Link>
          <div className="my-1 border-t border-brand-hairline" />
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            disabled={signingOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5M21 12H9" />
            </svg>
            {signingOut ? "Logging out..." : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
}
