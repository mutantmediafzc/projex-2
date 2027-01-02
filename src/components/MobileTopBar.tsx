"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { useScrollingDown } from "@/lib/useScrollingDown";
import HeaderNotificationsButton from "@/components/HeaderNotificationsButton";

type Me = { firstName: string; initials: string; avatarUrl: string | null };

/**
 * The phone top bar, as in the client portal: two floating pills, the person (photo, greeting and first name)
 * on the left and the bell on the right. They slide away while scrolling down and come back on the way up.
 * No transform while shown, so the bell's full-page notifications (position: fixed) still cover the screen.
 */
export default function MobileTopBar() {
  const hidden = useScrollingDown();
  const [me, setMe] = useState<Me | null>(null);
  const [hour, setHour] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.auth.getUser();
      const user = data.user;
      if (!user || !alive) return;
      const meta = (user.user_metadata || {}) as Record<string, unknown>;
      const { data: row } = await supabaseClient.from("users").select("avatar_url, full_name").eq("id", user.id).maybeSingle();
      if (!alive) return;
      const fullName = (row?.full_name as string | null) || [meta.first_name, meta.last_name].filter(Boolean).join(" ") || user.email || "";
      const parts = fullName.split(" ").filter(Boolean);
      setMe({
        firstName: (meta.first_name as string) || parts[0] || fullName,
        initials: ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "U",
        avatarUrl: (row?.avatar_url as string | null) || (meta.avatar_url as string) || null,
      });
      setHour(new Date().getHours());
    })();
    return () => {
      alive = false;
    };
  }, []);

  const greeting = hour == null ? " " : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div
      className={`fixed inset-x-0 top-0 z-[90] flex items-center gap-3 px-4 transition-transform duration-300 ease-out motion-reduce:transition-none print:hidden sm:hidden ${hidden ? "-translate-y-[140%]" : ""}`}
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      <Link href="/profile?tab=profile" aria-label="My profile" className="flex h-12 min-w-0 items-center gap-2.5 rounded-full bg-white py-1 pl-1 pr-5 shadow-[0_8px_28px_rgba(17,17,17,0.14)]">
        {me?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={me.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full border-2 border-white bg-white object-cover shadow-[0_0_0_1px_#E8E6E0]" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--g-eef6e2)] text-sm font-bold text-[#111111]">{me?.initials ?? ""}</span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[11px] leading-tight text-[#6B6A65]">{greeting}</span>
          <span className="block truncate text-[15px] font-semibold leading-tight text-[#111111]">{me?.firstName ?? " "}</span>
        </span>
      </Link>
      <div className="flex-1" />
      <div className="cream-bell-pill">
        <HeaderNotificationsButton />
      </div>
    </div>
  );
}
