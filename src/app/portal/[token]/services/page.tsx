"use client";

import Link from "next/link";
import { SERVICE_KEYS, SECTIONS, availableSections, usePortal, waitingFor } from "../portalData";
import { SectionIcon } from "../icons";
import { Chevron, Empty, SectionHeader } from "../ui";

const ABOUT: Partial<Record<string, string>> = {
  social: "Posts, analytics, strategy and reports",
  seo: "Articles, analytics, strategy and reports",
  email: "Campaigns, analytics, plans and reports",
  ads: "Campaigns, analytics and reports",
  website: "Progress and timeline",
};

/** Services: every service the client has with us, each opening its own page. */
export default function PortalServices() {
  const { token, data } = usePortal();
  const have = new Set(availableSections(data).map((s) => s.key));
  const services = SECTIONS.filter((s) => SERVICE_KEYS.includes(s.key) && have.has(s.key));
  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader title="Services" subtitle="Everything we do for you." tabs={[]} active="" onTab={() => {}} />
      <div className="mt-5 grid gap-3 md:grid-cols-2 md:gap-4">
        {services.length === 0 && <Empty text="Your services will appear here." />}
        {services.map((s, i) => {
          const waiting = waitingFor(data, s.key);
          return (
            <Link
              key={s.key}
              href={`/portal/${token}${s.path}`}
              className="portal-rise group flex items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-5"
              style={{ "--rise-delay": `${i * 60}ms` } as React.CSSProperties}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F4F3EF]">
                <SectionIcon section={s.key} className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[16px] font-semibold">
                  {s.label}
                  {waiting > 0 && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-1.5 text-[11px] font-semibold">{waiting} to approve</span>}
                </p>
                <p className="truncate text-[13px] text-[#8F8D87]">{ABOUT[s.key]}</p>
              </div>
              <Chevron />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
