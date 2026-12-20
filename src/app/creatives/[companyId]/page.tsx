"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import CreativesBoard from "@/components/creatives/CreativesBoard";

type Company = { id: string; name: string; logo_url: string | null };

export default function CreativesClientPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = use(params);
  const [company, setCompany] = useState<Company | null>(null);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("companies")
      .select("id, name, logo_url")
      .eq("id", companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setCompany((data as Company | null) ?? null);
      });
    return () => {
      alive = false;
    };
  }, [companyId]);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/creatives" className="no-lift text-sm font-semibold text-brand-olive hover:underline">
          ← Creatives
        </Link>
        <div className="mt-1 flex items-center gap-3">
          {company?.logo_url && (
            <span className="relative flex h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
              <Image src={company.logo_url} alt="" fill sizes="40px" className="object-contain p-1" />
            </span>
          )}
          <h1 className="text-2xl font-semibold text-slate-900">{company?.name ?? "Client"}</h1>
          {company && (
            <Link href={`/companies/${company.id}`} className="no-lift text-sm font-semibold text-brand-olive hover:underline">
              Company page
            </Link>
          )}
        </div>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <CreativesBoard companyId={companyId} />
      </Suspense>
    </div>
  );
}
