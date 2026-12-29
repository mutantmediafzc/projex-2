"use client";

import { useEffect, useState } from "react";
import type { Totals } from "@/lib/ads/types";

export type PortalCampaign = {
  id: string;
  name: string;
  objective: string | null;
  start_date: string | null;
  end_date: string | null;
  currency: string;
  budget: number;
  platforms: string[];
  totals: Totals | null;
};
export type PortalAdReport = { month: string; title: string | null; summary: string | null; next_steps: string | null; totals: Totals | null; previous?: Totals | null };
export type PortalAds = { month: string; campaigns: PortalCampaign[]; totals: Totals; reports: PortalAdReport[] };

/** The client's Performance Marketing for a month (live from Meta and Google Ads). */
export function useAds(token: string, month: string, enabled = true) {
  const [state, setState] = useState<{ key: string; data: PortalAds | null; error: string | null }>({ key: "", data: null, error: null });
  const key = `${token}:${month}`;
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/ads?month=${month}`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (alive) setState({ key, data: ok ? (body as PortalAds) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load the figures.") });
      })
      .catch(() => alive && setState({ key, data: null, error: "Couldn't load the figures." }));
    return () => {
      alive = false;
    };
  }, [token, month, key, enabled]);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: enabled && !current };
}

export const thisMonth = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 7);
