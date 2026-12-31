"use client";

import { useEffect, useMemo, useState } from "react";
import GscPeriodPicker from "@/components/GscPeriodPicker";
import { lastDays } from "@/components/PeriodPicker";
import LoadingBlock from "@/components/LoadingBlock";
import { money, platformMeta, type AdCampaign } from "@/lib/campaigns";
import { AD_PLATFORM_LABEL, addTotals, emptyTotals, mergeDays, type AdAccount, type AdCampaignOption, type AdLink, type AdPlatform, type LinkFigures, type Totals, type AdRow, type AdsetRow, type DayRow } from "@/lib/ads/types";
import { AdsPerformance, AdsTable, AdsetsTable, adsApi, compact, platformLogo, resultKey, resultLabel } from "@/components/performance/adsShared";

type Status = { meta: { name: string | null; expires: string | null } | null; google: { email: string; ready: boolean } | null; canConnect: boolean };
type Figures = { links: LinkFigures[]; totals: Totals; days: DayRow[]; ads: AdRow[]; adsets?: AdsetRow[] };
type Result = { links: AdLink[]; current: Figures | null; previous: { totals: Totals; byPlatform?: Partial<Record<AdPlatform, Totals>> } | null };

const formatDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A campaign's Analytics tab: live figures from its linked Meta Ads and Google Ads campaigns. */
export default function CampaignAnalytics({ campaign, onLinksSaved }: { campaign: AdCampaign; onLinksSaved: (links: AdLink[]) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [range, setRange] = useState(() => lastDays(30));
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  // All platforms together, or just Meta (Facebook and Instagram) or Google Ads.
  const [view, setView] = useState<"all" | AdPlatform>("all");
  const links = useMemo(() => (campaign.ad_links ?? []).filter((l) => l.campaigns.length), [campaign.ad_links]);

  useEffect(() => {
    adsApi<Status>("/api/ads/status").then(setStatus, () => setStatus(null));
  }, []);

  useEffect(() => {
    if (!links.length) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the loading state while the figures are fetched
    setLoading(true);
    setError(null);
    adsApi<Result>(`/api/performance-marketing/campaigns/${campaign.id}/analytics?from=${range.from}&to=${range.to}`)
      .then((r) => alive && setData(r))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Couldn't load the figures."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [campaign.id, range.from, range.to, links]);

  const currency = links.find((l) => l.currency)?.currency ?? campaign.currency;
  const days = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;
  const prevLabel = `previous ${days === 1 ? "day" : `${days} days`}`;
  const all = data?.current;
  const shown = view;
  // The figures for the chosen view: everything, or one platform's links only.
  const cur = useMemo(() => {
    if (!all || shown === "all") return all;
    const own = all.links.filter((l) => l.link.platform === shown && l.figures);
    if (!own.length) return null;
    return {
      links: own,
      totals: own.reduce((sum, l) => addTotals(sum, l.figures!.totals), emptyTotals()),
      days: mergeDays(own.map((l) => l.figures!.days)),
      ads: all.ads.filter((a) => a.platform === shown),
      adsets: (all.adsets ?? []).filter((a) => a.platform === shown),
    };
  }, [all, shown]);
  const prevTotals = shown === "all" ? (data?.previous?.totals ?? null) : (data?.previous?.byPlatform?.[shown] ?? null);
  const r = resultKey(campaign.objective);

  return (
    <div className="space-y-4">
      <ConnectionBar status={status} />

      {linking || !links.length ? (
        <LinkEditor
          campaign={campaign}
          status={status}
          onCancel={links.length ? () => setLinking(false) : undefined}
          onSaved={(saved) => {
            setLinking(false);
            onLinksSaved(saved);
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] text-[#6B6A65]">
                {formatDay(range.from)} to {formatDay(range.to)} · changes compared with the {prevLabel}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8F8D87]">
                {links.map((l) => (
                  <span key={`${l.platform}-${l.account_id}`} className="flex items-center gap-1.5">
                    <span className="scale-75">{platformLogo(l.platform)}</span>
                    {l.account_name} · {l.campaigns.length} {l.campaigns.length === 1 ? "campaign" : "campaigns"}
                  </span>
                ))}
                <button type="button" onClick={() => setLinking(true)} className="font-semibold text-[#111111] hover:underline">
                  Change linked campaigns
                </button>
              </p>
            </div>
            <GscPeriodPicker value={range} onChange={setRange} initial="30" longest={12} />
          </div>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          {(data?.current?.links ?? [])
            .filter((l) => l.error)
            .map((l) => (
              <p key={`${l.link.platform}-${l.link.account_id}`} className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {AD_PLATFORM_LABEL[l.link.platform]} ({l.link.account_name}): {l.error}
              </p>
            ))}

          {all && (
            <div className="flex flex-wrap gap-2">
              {(["all", "meta", "google"] as ("all" | AdPlatform)[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setView(p)}
                  className={`flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-medium ${shown === p ? "border-[color:var(--g-d4f26a)] bg-[color:var(--g-d4f26a)] text-[#111111]" : "border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
                >
                  {p === "all" ? (
                    "All platforms"
                  ) : (
                    <>
                      {platformLogo(p)} {p === "meta" ? "Meta (Facebook & Instagram)" : "Google Ads"}
                    </>
                  )}
                </button>
              ))}
            </div>
          )}

          {loading && !cur ? (
            <div className="space-y-4" role="status" aria-label="Loading figures from Meta and Google Ads">
              <div className="rounded-[24px] border border-[#ECEAE4] bg-white/60 p-3 md:p-4">
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-[104px] animate-pulse rounded-[18px] bg-[#F1F0EC]" />
                  ))}
                </div>
                <div className="mt-4 h-[260px] animate-pulse rounded-[18px] bg-[#F7F6F3]" />
              </div>
              <LoadingBlock className="h-24" label="Loading figures from Meta and Google Ads" />
            </div>
          ) : cur ? (
            <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
              <AdsPerformance totals={cur.totals} prev={prevTotals} days={cur.days} currency={currency} objective={campaign.objective} prevLabel={prevLabel} />

              <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white">
                <h3 className="border-b border-[#ECEAE4] px-5 py-4 text-[17px] font-semibold tracking-[-0.01em] text-[#111111]">By platform</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                        <th className="px-5 py-3">Platform</th>
                        <th className="px-3 py-3 text-right">Spent</th>
                        <th className="px-3 py-3 text-right">Budget</th>
                        <th className="px-3 py-3 text-right">Impressions</th>
                        <th className="px-3 py-3 text-right">Clicks</th>
                        <th className="px-3 py-3 text-right">{resultLabel(campaign.objective)}</th>
                        <th className="px-5 py-3 text-right">Cost per result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cur.links
                        .filter((l) => l.figures)
                        .map((l) => {
                          const t = l.figures!.totals;
                          const budget = campaign.platform_budgets.find((b) => b.platform === l.link.platform)?.amount;
                          return (
                            <tr key={`${l.link.platform}-${l.link.account_id}`} className="border-b border-slate-100 last:border-0">
                              <td className="px-5 py-2.5">
                                <span className="flex items-center gap-2">
                                  {platformLogo(l.link.platform)}
                                  <span>
                                    <span className="block font-medium text-slate-900">{platformMeta(l.link.platform).label}</span>
                                    <span className="text-xs text-slate-500">{l.link.account_name}</span>
                                  </span>
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{money(t.spend, l.link.currency ?? currency)}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                                {budget ? `${money(Number(budget), campaign.currency)} · ${Math.round((t.spend / Number(budget)) * 100)}% used` : "–"}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{compact(t.impressions)}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{compact(t.clicks)}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{compact(t[r])}</td>
                              <td className="px-5 py-2.5 text-right tabular-nums">{t[r] ? money(t.spend / t[r], l.link.currency ?? currency) : "–"}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white">
                <h3 className="border-b border-[#ECEAE4] px-5 py-4 text-[17px] font-semibold tracking-[-0.01em] text-[#111111]">Ad sets</h3>
                <AdsetsTable rows={cur.adsets ?? []} currency={currency} objective={campaign.objective} />
              </div>
              <div className="overflow-hidden rounded-[24px] border border-[#ECEAE4] bg-white">
                <h3 className="border-b border-[#ECEAE4] px-5 py-4 text-[17px] font-semibold tracking-[-0.01em] text-[#111111]">Ads</h3>
                <AdsTable ads={cur.ads} currency={currency} objective={campaign.objective} />
              </div>
            </div>
          ) : all ? (
            <div className="rounded-[24px] border border-dashed border-[#DCD9D2] bg-white px-6 py-10 text-center">
              <p className="text-sm text-slate-600">No {shown === "google" ? "Google Ads" : "Meta"} campaigns are linked to this campaign yet.</p>
              <button type="button" onClick={() => setLinking(true)} className="mt-3 text-sm font-semibold text-brand-olive hover:underline">
                Link {shown === "google" ? "Google Ads" : "Meta"} campaigns
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Sends the browser to Facebook or Google to (re)connect the ads login. */
async function startConnect(which: "meta" | "google") {
  const { url } =
    which === "meta"
      ? await adsApi<{ url: string }>("/api/ads/meta/connect", { method: "POST" })
      : await adsApi<{ url: string }>("/api/seo/google/connect", { method: "POST", body: JSON.stringify({ back: window.location.pathname }) });
  window.location.href = url;
}

/** A button that reconnects one ads login, for when the saved login can't read the ad accounts. */
function ReconnectButton({ which }: { which: "meta" | "google" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          startConnect(which).catch((e: unknown) => {
            setError(e instanceof Error ? e.message : "Couldn't start the connection.");
            setBusy(false);
          });
        }}
        className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
      >
        {platformLogo(which)} {busy ? "Opening…" : which === "meta" ? "Reconnect Meta Ads" : "Reconnect Google (allow Google Ads)"}
      </button>
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </span>
  );
}

/** What is and isn't connected, with the buttons to connect. */
function ConnectionBar({ status }: { status: Status | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!status) return null;
  const metaOk = Boolean(status.meta);
  const googleOk = Boolean(status.google?.ready);
  if (metaOk && googleOk) return null;

  async function connect(which: "meta" | "google") {
    setBusy(which);
    setError(null);
    try {
      await startConnect(which);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the connection.");
      setBusy(null);
    }
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">Connect the ad platforms to see live figures</p>
      <p className="mt-0.5 text-amber-800">One login each, for every client: Mutant Media&apos;s access to the clients&apos; ad accounts is used.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!metaOk && (
          <button type="button" disabled={!status.canConnect || busy !== null} onClick={() => void connect("meta")} className="flex items-center gap-2 rounded-full border border-amber-300 bg-white px-3.5 py-1.5 font-semibold text-slate-900 hover:bg-amber-100 disabled:opacity-50">
            {platformLogo("meta")} {busy === "meta" ? "Opening Facebook…" : "Connect Meta Ads"}
          </button>
        )}
        {!googleOk && (
          <button type="button" disabled={busy !== null} onClick={() => void connect("google")} className="flex items-center gap-2 rounded-full border border-amber-300 bg-white px-3.5 py-1.5 font-semibold text-slate-900 hover:bg-amber-100 disabled:opacity-50">
            {platformLogo("google")} {busy === "google" ? "Opening Google…" : status.google ? "Reconnect Google (allow Google Ads)" : "Connect Google Ads"}
          </button>
        )}
      </div>
      {!status.canConnect && !metaOk && <p className="mt-2 text-xs text-amber-800">An Admin connects Meta Ads.</p>}
      {error && <p className="mt-2 text-xs text-rose-700">{error}</p>}
    </div>
  );
}

/** Pick the Meta / Google Ads campaigns that make up this campaign. */
function LinkEditor({ campaign, status, onCancel, onSaved }: { campaign: AdCampaign; status: Status | null; onCancel?: () => void; onSaved: (links: AdLink[]) => void }) {
  const [draft, setDraft] = useState<AdLink[]>(() => campaign.ad_links ?? []);
  const [platform, setPlatform] = useState<AdPlatform>(() => (campaign.platform_budgets.some((b) => b.platform === "google") && !campaign.platform_budgets.some((b) => b.platform === "meta") ? "google" : "meta"));
  const [accounts, setAccounts] = useState<Record<string, AdAccount[] | string>>({});
  const [account, setAccount] = useState<AdAccount | null>(null);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<AdCampaignOption[] | string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = platform === "meta" ? Boolean(status?.meta) : Boolean(status?.google?.ready);
  const list = accounts[platform];

  useEffect(() => {
    if (!ready || list) return;
    adsApi<{ accounts: AdAccount[] }>(`/api/ads/accounts?platform=${platform}`).then(
      (r) => setAccounts((a) => ({ ...a, [platform]: r.accounts })),
      (e: unknown) => setAccounts((a) => ({ ...a, [platform]: e instanceof Error ? e.message : "Couldn't load the ad accounts." })),
    );
  }, [platform, ready, list]);

  useEffect(() => {
    if (!account) return;
    let alive = true;
    adsApi<{ campaigns: AdCampaignOption[] }>(`/api/ads/campaigns?platform=${platform}&account=${encodeURIComponent(account.id)}`).then(
      (r) => alive && setOptions(r.campaigns),
      (e: unknown) => alive && setOptions(e instanceof Error ? e.message : "Couldn't load the campaigns."),
    );
    return () => {
      alive = false;
    };
  }, [account, platform]);

  const current = account ? draft.find((l) => l.platform === platform && l.account_id === account.id) : undefined;
  const picked = new Set(current?.campaigns.map((c) => c.id) ?? []);

  function toggle(option: AdCampaignOption) {
    if (!account) return;
    setDraft((d) => {
      const rest = d.filter((l) => !(l.platform === platform && l.account_id === account.id));
      const chosen = current?.campaigns ?? [];
      const next = picked.has(option.id) ? chosen.filter((c) => c.id !== option.id) : [...chosen, { id: option.id, name: option.name }];
      return next.length ? [...rest, { platform, account_id: account.id, account_name: account.name, currency: account.currency, campaigns: next }] : rest;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { links } = await adsApi<{ links: AdLink[] }>(`/api/performance-marketing/campaigns/${campaign.id}/analytics`, { method: "PUT", body: JSON.stringify({ links: draft }) });
      onSaved(links);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  const accountList = Array.isArray(list) ? list.filter((a) => !search.trim() || `${a.name} ${a.owner ?? ""} ${a.id}`.toLowerCase().includes(search.trim().toLowerCase())) : [];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold text-slate-900">Link this campaign to its ads</h3>
      <p className="mt-0.5 text-sm text-slate-600">Choose the Meta and Google Ads campaigns that belong to “{campaign.name}”. Their figures show here and in the Report tab.</p>

      <div className="mt-4 inline-flex rounded-full border border-slate-200 bg-slate-50 p-1">
        {(["meta", "google"] as AdPlatform[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setPlatform(p);
              setAccount(null);
              setOptions(null);
              setSearch("");
            }}
            className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold ${platform === p ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {platformLogo(p)} {AD_PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>

      {!ready ? (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-600">Connect {AD_PLATFORM_LABEL[platform]} above first.</p>
      ) : !list ? (
        <LoadingBlock className="mt-4 h-32" label="Loading ad accounts" />
      ) : typeof list === "string" ? (
        <div className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {list}
          {status?.canConnect && <ReconnectButton which={platform} />}
        </div>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-600">Ad account</p>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ad accounts" className="mb-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand-olive" />
            <ul className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
              {accountList.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setAccount(a);
                      setOptions(null);
                    }}
                    className={`flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 ${account?.id === a.id ? "bg-brand-olive-tint" : "hover:bg-slate-50"}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-900">{a.name}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[a.owner, a.id.replace("act_", ""), a.currency].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {draft.some((l) => l.platform === platform && l.account_id === a.id) && <span className="shrink-0 rounded-full bg-brand-olive px-2 py-0.5 text-[10px] font-semibold text-white">Linked</span>}
                  </button>
                </li>
              ))}
              {!accountList.length && <li className="px-3 py-4 text-center text-sm text-slate-500">No ad accounts found.</li>}
            </ul>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-600">Campaigns {account ? `in ${account.name}` : ""}</p>
            {!account ? (
              <p className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-sm text-slate-500">Choose an ad account.</p>
            ) : options === null ? (
              <LoadingBlock className="h-32" label="Loading campaigns" />
            ) : typeof options === "string" ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{options}</p>
            ) : (
              <ul className="max-h-[21rem] overflow-y-auto rounded-xl border border-slate-200">
                {options.map((o) => (
                  <li key={o.id}>
                    <label className="flex cursor-pointer items-start gap-3 border-b border-slate-100 px-3 py-2 text-sm last:border-0 hover:bg-slate-50">
                      <input type="checkbox" checked={picked.has(o.id)} onChange={() => toggle(o)} className="mt-0.5 h-4 w-4 accent-brand-olive" />
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-900">{o.name}</span>
                        <span className="text-xs text-slate-500">{[o.status?.toLowerCase().replace(/_/g, " "), o.start && `from ${formatDay(o.start)}`].filter(Boolean).join(" · ")}</span>
                      </span>
                    </label>
                  </li>
                ))}
                {!options.length && <li className="px-3 py-4 text-center text-sm text-slate-500">No campaigns in this account.</li>}
              </ul>
            )}
          </div>
        </div>
      )}

      {draft.length > 0 && (
        <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Linked</p>
          {draft.map((l) => (
            <p key={`${l.platform}-${l.account_id}`} className="text-slate-800">
              {AD_PLATFORM_LABEL[l.platform]} · {l.account_name}: {l.campaigns.map((c) => c.name).join(", ")}
            </p>
          ))}
        </div>
      )}
      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
        )}
        <button type="button" disabled={saving} onClick={() => void save()} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {saving ? "Saving…" : "Save links"}
        </button>
      </div>
    </div>
  );
}
