"use client";

import { useEffect, useRef, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { setShareAuth } from "@/lib/shareFetch";
import type { SocialStrategyItem } from "@/app/api/portal/[token]/social/route";
import SeoReport from "@/app/portal/[token]/seo/SeoReport";
import SeoStrategyDetail from "@/app/portal/[token]/seo/SeoStrategyDetail";
import SocialReport from "@/app/portal/[token]/social/SocialReport";
import SocialStrategyDetail from "@/app/portal/[token]/social/SocialStrategyDetail";

const KINDS = ["seo-strategy", "seo-report", "social-strategy", "social-report"] as const;
type Kind = (typeof KINDS)[number];

const noop = () => undefined;

/**
 * A strategy or report laid out exactly as the client portal shows it, then printed to PDF.
 * Opened from Cream's Download PDF buttons; drafts print too, because it's the team asking.
 */
export default function PrintDocument({ kind, projectId, month }: { kind: string; projectId: string; month: string }) {
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [socialStrategy, setSocialStrategy] = useState<SocialStrategyItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const printed = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const valid = (KINDS as readonly string[]).includes(kind) && /^\d{4}-\d{2}$/.test(month);

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.auth.getSession();
      const access = data.session?.access_token ?? null;
      if (!access) return alive && setError("Sign in to Cream to download this PDF.");
      setShareAuth(access);
      if (kind === "social-strategy") {
        const { data: row, error: rowError } = await supabaseClient.from("social_strategies").select("month, title, data").eq("project_id", projectId).eq("month", `${month}-01`).maybeSingle();
        if (!alive) return;
        if (rowError || !row) return setError("This strategy couldn't be found.");
        setSocialStrategy({ month, title: row.title as string | null, data: row.data as SocialStrategyItem["data"] });
        return;
      }
      const res = await fetch(`/api/print/token?project=${encodeURIComponent(projectId)}`, { headers: { Authorization: `Bearer ${access}` } });
      const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!alive) return;
      if (!res.ok || !body.token) return setError(body.error ?? "Could not prepare the PDF.");
      setShareToken(body.token);
    })();
    return () => {
      alive = false;
      setShareAuth(null);
    };
  }, [kind, projectId, month, valid]);

  // Print once the document has loaded (no loading placeholders left) and its numbers have settled.
  useEffect(() => {
    if (!shareToken && !socialStrategy) return;
    const timer = window.setInterval(() => {
      const root = rootRef.current;
      if (!root || printed.current) return;
      const loading = root.querySelector(".animate-pulse");
      const ready = root.querySelector("article, section, h1, h2");
      if (loading || !ready) return;
      printed.current = true;
      window.clearInterval(timer);
      window.setTimeout(() => window.print(), 1200);
    }, 400);
    return () => window.clearInterval(timer);
  }, [shareToken, socialStrategy]);

  const k = kind as Kind;
  return (
    <div className="print-doc min-h-screen bg-[#F4F3EF] text-[#111111]">
      <style>{`
        .print-doc .print\\:hidden { display: none !important; }
        .print-doc *, .print-doc *::before, .print-doc *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }
        @media print {
          @page { size: A4; margin: 10mm 8mm; }
          html, body { background: #F4F3EF !important; }
          body *:not(:has(.print-doc)):not(.print-doc):not(.print-doc *) { display: none !important; }
          *:has(.print-doc) { display: block !important; overflow: visible !important; height: auto !important; min-height: 0 !important; position: static !important; margin: 0 !important; padding: 0 !important; background: #F4F3EF !important; }
          .print-doc { padding: 0 !important; min-height: 0 !important; }
          .print-doc article, .print-doc section > div > div { break-inside: avoid; }
          .print-doc h2, .print-doc h3 { break-after: avoid; }
          .print-hide { display: none !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <div className="print-hide mx-auto flex max-w-[1100px] items-center justify-between gap-3 px-6 pt-6 text-sm text-[#6B6A65]">
        <span>{error ? "" : "Your PDF opens in the print window. Choose “Save as PDF”."}</span>
        <button type="button" onClick={() => window.print()} className="rounded-full bg-[#111111] px-5 py-2 font-medium text-white hover:opacity-90">
          Download PDF
        </button>
      </div>
      <div ref={rootRef} className="mx-auto max-w-[1100px] px-6 py-6">
        {!valid ? (
          <p className="rounded-[24px] border border-[#ECEAE4] bg-white p-10 text-center text-[14px] text-[#6B6A65]">This PDF link isn&apos;t valid.</p>
        ) : error ? (
          <p className="rounded-[24px] border border-[#ECEAE4] bg-white p-10 text-center text-[14px] text-[#6B6A65]">{error}</p>
        ) : k === "social-strategy" ? (
          socialStrategy && <SocialStrategyDetail s={socialStrategy} onBack={noop} />
        ) : !shareToken ? (
          <div className="h-[220px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        ) : k === "seo-strategy" ? (
          <SeoStrategyDetail shareToken={shareToken} month={month} onBack={noop} />
        ) : k === "seo-report" ? (
          <SeoReport shareToken={shareToken} month={month} onBack={noop} />
        ) : (
          <SocialReport shareToken={shareToken} month={month} onBack={noop} />
        )}
      </div>
    </div>
  );
}
