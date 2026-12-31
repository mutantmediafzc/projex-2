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

  if (!picked) return <p className="m-4 rounded-[20px] border border-[#ECEAE4] bg-white p-8 text-center text-sm text-slate-500 md:mx-6 lg:mx-8">{EMPTY[service]}</p>;

  return (
    <div>
      {calendars.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pt-4 md:px-6 lg:px-8 [scrollbar-width:none]">
          {calendars.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => router.replace(`${pathname}?calendar=${c.id}`)}
              className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${c.id === picked.id ? "bg-[#111111] text-white" : "bg-[#F3F2EE] text-[#3A3A36]"}`}
            >
              {c.name}
              {c.waiting > 0 && <span className="rounded-full bg-[color:var(--g-a3d65c)] px-1.5 text-[11px] font-bold text-[#111111]">{c.waiting}</span>}
            </button>
          ))}
        </div>
      )}
      <SharedCalendarView key={`${picked.token}:${params.get("open") ?? ""}:${params.get("tab") ?? ""}`} token={picked.token} embedded link={`?${params.toString()}`} />
    </div>
  );
}
