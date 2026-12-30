"use client";

import { usePortal } from "../portalData";
import { SectionHeader } from "../ui";

/** Settings: the client's account and the people they work with. More settings will come here. */
export default function PortalSettings() {
  const { data } = usePortal();
  const team = data?.team ?? [];
  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader title="Settings" subtitle="Your account." tabs={[]} active="" onTab={() => {}} />
      <div className="mt-5 space-y-4">
        <section className="flex items-center gap-4 rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
          {data?.company.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.company.logoUrl} alt="" className="h-14 w-14 shrink-0 rounded-full border border-[#E8E6E0] bg-white object-contain p-1" />
          ) : (
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#EEF6E2] text-lg font-bold">{data?.company.name.charAt(0)}</span>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Account</p>
            <p className="truncate text-[18px] font-semibold">{data?.company.name}</p>
            <p className="text-[13px] text-[#6B6A65]">Client portal by Mutant Media</p>
          </div>
        </section>

        {team.length > 0 && (
          <section className="rounded-[24px] border border-[#ECEAE4] bg-white p-4 md:p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Your team</p>
            <div className="mt-3 divide-y divide-[#F1F0EC]">
              {team.map((p) => (
                <div key={p.name} className="flex items-center gap-3 py-3">
                  {p.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.avatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F4F3EF] font-semibold">{p.name.charAt(0)}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{p.name}</p>
                    <p className="truncate text-[12px] text-[#8F8D87]">{p.title ?? "Account manager"}</p>
                  </div>
                  {p.email && (
                    <a href={`mailto:${p.email}`} className="flex h-9 shrink-0 items-center rounded-full border border-[#ECEAE4] px-4 text-[13px] font-medium hover:bg-[#F7F6F3]">
                      Email
                    </a>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <p className="rounded-[24px] bg-[#F7F6F3] px-4 py-5 text-center text-[13px] text-[#6B6A65]">More settings are on the way.</p>
      </div>
    </div>
  );
}
