"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import type { PortalService } from "@/lib/portal";
import { usePortal } from "./portalData";

const EMPTY: Record<PortalService, string> = {
  social: "No social media calendar yet.",
  seo: "No SEO & GEO work yet.",
  email: "No Email & WhatsApp campaigns yet.",
};

/** Social Media, SEO & GEO and Email & WhatsApp: the client's calendar for that service (a picker when there are several). */
export default function CalendarSection({ service }: { service: PortalService }) {
  const { data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const calendars = (data?.calendars ?? []).filter((c) => c.service === service);
  const picked = calendars.find((c) => c.id === params.get("calendar")) ?? calendars[0];

  if (!picked) return <p className="m-4 rounded-3xl bg-white p-8 text-center text-sm text-slate-500 md:m-8">{EMPTY[service]}</p>;

  return (
    <div>
      {calendars.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pt-4 md:px-8 [scrollbar-width:none]">
          {calendars.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => router.replace(`${pathname}?calendar=${c.id}`)}
              className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${c.id === picked.id ? "bg-brand-brown text-white" : "bg-white text-slate-700"}`}
            >
              {c.name}
              {c.waiting > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[11px] text-white">{c.waiting}</span>}
            </button>
          ))}
        </div>
      )}
      <SharedCalendarView key={picked.token} token={picked.token} embedded />
    </div>
  );
}
