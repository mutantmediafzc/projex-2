import type Anthropic from "@anthropic-ai/sdk";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { companyContactsFilter } from "@/lib/contactCompanies";
import { yearBalance, policyFor, isRemoteStaff, leaveYearOf } from "@/lib/leaveYearBalances";
import { loadReport } from "@/lib/seoReportServer";
import { liveSeoAnalytics } from "@/lib/seo/liveAnalytics";
import { AI_TARGET_METRICS, TARGET_METRICS, strategyTitle, type StrategyData } from "@/lib/seoStrategy";

/**
 * Read-only Cream lookups for the Claude tab.
 *
 * Every tool runs server-side with the service role, so the access rules of the
 * Cream UI are enforced here explicitly (same rules as the sidebar and pages):
 * - Everyone: deals (LMS), projects (without values), their own tasks, their own expense requests.
 * - Admins: people, companies, quotations, invoices, finance totals, project values, anyone's tasks.
 * - Super Admins and people with expense access: everyone's expenses.
 * Nothing here writes to the database, except save_seo_strategy_draft, which creates a draft strategy
 * only after the user has said yes in the chat (never published; the team edits and publishes it in Cream).
 */

export type CreamAccess = {
  userId: string;
  name: string;
  email: string | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  /** Owners see everything, salaries included. */
  isOwner: boolean;
  /** Sees everyone's expenses (Super Admins and expense access), like the Expenses page. */
  hasExpenseAccess: boolean;
};

const MAX_ROWS = 50;

export async function resolveAccess(user: User): Promise<CreamAccess> {
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const metaRole = typeof meta.role === "string" ? meta.role.toLowerCase() : "";
  let isAdmin = metaRole === "admin" || metaRole === "super_admin" || metaRole === "owner" || metaRole === "expense";
  let hasExpenseAccess = meta.expense_access === true || metaRole === "expense";

  const { data: row } = await supabaseAdmin.from("users").select("role, full_name").eq("id", user.id).maybeSingle();
  const dbRole = typeof row?.role === "string" ? row.role.toLowerCase() : "";
  if (!isAdmin && (dbRole === "admin" || dbRole === "super_admin" || dbRole === "owner" || dbRole === "expense")) isAdmin = true;
  if (dbRole === "expense") hasExpenseAccess = true;

  const isOwner = metaRole === "owner" || dbRole === "owner";
  const isSuperAdmin = isOwner || metaRole === "super_admin" || dbRole === "super_admin";

  return {
    userId: user.id,
    name: (row?.full_name as string | null) || (meta.full_name as string | undefined) || user.email || "there",
    email: user.email ?? null,
    isAdmin,
    isSuperAdmin,
    isOwner,
    hasExpenseAccess: isSuperAdmin || hasExpenseAccess,
  };
}

type ToolDef = Anthropic.Tool & { access: "all" | "admin" | "expense" };

const TOOL_DEFS: ToolDef[] = [
  {
    name: "search_deals",
    access: "all",
    description:
      "Search the Deals pipeline (LMS leads). Returns lead name, email, website, stage, pipeline, amount, owner, company and dates. Use for questions about leads, deals, pipeline stages or who owns a lead.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in lead name, email, website or company." },
        stage: { type: "string", description: "Exact lead stage to filter by, e.g. new, qualified, won, lost." },
        assigned_to_me: { type: "boolean", description: "Only leads assigned to the current user." },
        created_from: { type: "string", description: "ISO date (YYYY-MM-DD), earliest created date." },
        created_to: { type: "string", description: "ISO date (YYYY-MM-DD), latest created date." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "search_projects",
    access: "all",
    description:
      "Search projects. Returns name, company, status, pipeline, type, start and due dates, and archived flag (value only for admins).",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in project or company name." },
        status: { type: "string", description: "Exact project status to filter by." },
        include_archived: { type: "boolean", description: "Include archived projects (default false)." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "search_tasks",
    access: "all",
    description:
      "Search tasks. Non-admins only ever get their own tasks. Admins can see anyone's tasks and filter by assignee name. Returns task name, status, priority, date, project and assignee.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in task name or content." },
        status: { type: "string", enum: ["in_progress", "completed"], description: "Task status." },
        assignee_name: { type: "string", description: "Admins only: part of the assignee's name. Ignored for non-admins." },
        due_from: { type: "string", description: "ISO date, earliest activity date." },
        due_to: { type: "string", description: "ISO date, latest activity date." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "search_companies",
    access: "admin",
    description: "Search companies (clients and prospects). Returns name, sector, website, email, phone, city, country, TRN and contact count.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in name, legal name, website or email." },
        sector: { type: "string", description: "Exact sector/industry." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "get_company",
    access: "admin",
    description:
      "Full picture of one company: details, its people, its projects, and its quotations and invoices with totals and payment status.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Company name (closest match is used)." },
        company_id: { type: "string", description: "Company id, if known." },
      },
    },
  },
  {
    name: "get_brand_profile",
    access: "all",
    description:
      "A client's brand profile: naming rules, tone of voice, banned words, audience, offers, key messages, Arabic notes, calls to action, hashtags and links. Read it before writing anything for or about a client, and follow it.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client or company name (closest match is used)." },
        company_id: { type: "string", description: "Company id, if known." },
      },
    },
  },
  {
    name: "search_people",
    access: "admin",
    description: "Search people (contacts). Returns name, job title, company, email, mobile, phone and whether they are the primary contact.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in name, email, job title or company." },
        company: { type: "string", description: "Part of the company name." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "search_staff",
    access: "all",
    description: "The Mutant Media team directory (Cream users): name, job title, email, office (Main Office in Dubai or Remote) and whether they still work here. Use for questions about staff, who does what, or someone's email.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in name, email or job title." },
        include_left: { type: "boolean", description: "Also list staff who have left. Default false." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "staff_leave",
    access: "all",
    description:
      "Holiday Tracker: who is on leave between two dates (approved leave only), plus public holidays in that range. Optionally filter to one person. Admins also get that person's leave balance for the year. Use for 'is X on leave today', 'who is off next week', 'when is X back'.",
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string", description: "Start date YYYY-MM-DD. Default today (Dubai)." },
        to: { type: "string", description: "End date YYYY-MM-DD. Default same as from." },
        person: { type: "string", description: "Part of the staff member's name or email." },
        include_pending: { type: "boolean", description: "Admins only: also list leave requests waiting for approval." },
      },
    },
  },
  {
    name: "search_finance_documents",
    access: "admin",
    description:
      "Search quotations and invoices. Returns number, type, status, client, project, issue/due/paid dates, total, amount paid and balance due.",
    input_schema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["quote", "invoice", "all"], description: "Quotations, invoices or both (default all)." },
        status: { type: "string", description: "Exact status, e.g. draft, sent, accepted, paid, overdue, cancelled." },
        client: { type: "string", description: "Part of the client or company name." },
        issued_from: { type: "string", description: "ISO date, earliest issue date." },
        issued_to: { type: "string", description: "ISO date, latest issue date." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "finance_summary",
    access: "admin",
    description:
      "Totals for a period: total quoted, total invoiced, total paid, outstanding and overdue, with counts. Use for revenue and cash questions.",
    input_schema: {
      type: "object",
      properties: {
        issued_from: { type: "string", description: "ISO date, start of the period (by issue date)." },
        issued_to: { type: "string", description: "ISO date, end of the period (by issue date)." },
      },
    },
  },
  {
    name: "search_expenses",
    access: "all",
    description:
      "Search expense requests. People with expense access see every expense; everyone else sees only the requests they made. Returns title, type, amount incl. VAT, date and status, plus the total of the rows returned.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match in title or type." },
        status: { type: "string", enum: ["pending", "requested", "paid", "rejected"] },
        date_from: { type: "string", description: "ISO date, earliest expense date." },
        date_to: { type: "string", description: "ISO date, latest expense date." },
        limit: { type: "integer", description: `Max rows, up to ${MAX_ROWS}.` },
      },
    },
  },
  {
    name: "get_seo_client",
    access: "all",
    description:
      "An SEO & GEO client's setup in Cream: website, Google connections, competitors, the ~40 tracked searches with their target pages, the AI questions, monthly article targets, and which reports (presented or draft) and strategies exist. Start here for any SEO, GEO, report or strategy work. If several SEO & GEO clients match, it lists them so you can pick or ask.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client, event or company name (closest match is used)." },
        client_id: { type: "string", description: "SEO & GEO client id, if known." },
      },
    },
  },
  {
    name: "get_seo_report",
    access: "all",
    description:
      "A monthly SEO & GEO report (the Reports tab): totals against the month before (clicks, impressions, CTR, position, searches showing the site, top 10 and top 3, Arabic searches, AI impressions, sessions, leads, website clicks), six-month trend, countries, top and new searches, climbers and slipped, top pages, tracked searches with positions, AI questions and citations, articles delivered and the written summary and priorities. Without a month it opens the latest report presented to the client, which is the baseline for strategies.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client name." },
        client_id: { type: "string", description: "SEO & GEO client id, if known." },
        month: { type: "string", description: "YYYY-MM. Leave out for the latest presented report." },
      },
    },
  },
  {
    name: "get_seo_analytics",
    access: "all",
    description:
      "Live Search Console and GA4 figures (the Analytics tab) for the last N days against the N days before: clicks, impressions, CTR, position, searches showing the site, top 10 and top 3, country split, top searches and pages, new searches that did not show before, question and AI-style searches, Google AI feature impressions, sessions, leads, website clicks (WhatsApp, calls, emails, address, socials) and visits from AI assistants.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client name." },
        client_id: { type: "string", description: "SEO & GEO client id, if known." },
        days: { type: "integer", description: "Period length in days, default 30." },
      },
    },
  },
  {
    name: "get_seo_articles",
    access: "all",
    description:
      "The Articles tab for one month: every article (website, LinkedIn, Google Business Profile, press release) with its date, status and links, and the month's article targets.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client name." },
        client_id: { type: "string", description: "SEO & GEO client id, if known." },
        month: { type: "string", description: "YYYY-MM, default this month." },
      },
    },
  },
  {
    name: "get_seo_strategy",
    access: "all",
    description:
      "A monthly SEO & GEO strategy (the Strategies tab): focus, focused countries, targets with baselines, AI plan, priorities and deliverables. Without a month it opens the latest one.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client name." },
        client_id: { type: "string", description: "SEO & GEO client id, if known." },
        month: { type: "string", description: "YYYY-MM. Leave out for the latest strategy." },
      },
    },
  },
  {
    name: "save_seo_strategy_draft",
    access: "all",
    description:
      "Creates a monthly SEO & GEO strategy in Cream as a DRAFT (never published) from the strategy you wrote in this conversation, so the team can edit it and publish it to the client portal. Only call it after the user has said yes to creating it in this conversation. It will not overwrite a published strategy; an existing draft for the month is replaced only with replace_draft: true, after the user agreed to replace it.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Client name." },
        client_id: { type: "string", description: "SEO & GEO client id, if known." },
        month: { type: "string", description: "Strategy month, YYYY-MM." },
        based_on: { type: "string", description: "YYYY-MM of the report the baselines come from." },
        focus: { type: "string", description: "The month's focus, two or three sentences." },
        countries: {
          type: "object",
          properties: { priority: { type: "array", items: { type: "string" } }, secondary: { type: "array", items: { type: "string" } } },
          description: "Focused countries by full English name (e.g. Libya, Kuwait).",
        },
        targets: {
          type: "array",
          description: "Search targets. key is one of clicks, impressions, search_queries, top10, top3, leads.",
          items: { type: "object", properties: { key: { type: "string" }, baseline: { type: "number" }, target: { type: "number" } }, required: ["key"] },
        },
        ai_targets: {
          type: "array",
          description: "AI targets. key is one of ai_named, ai_impressions, ai_pages, ai_citations, ai_readiness; out_of for ai_named (questions tracked).",
          items: { type: "object", properties: { key: { type: "string" }, baseline: { type: "number" }, target: { type: "number" }, out_of: { type: "number" } }, required: ["key"] },
        },
        ai_questions: {
          type: "array",
          items: { type: "object", properties: { prompt: { type: "string" }, named: { type: "boolean" }, competitors: { type: "array", items: { type: "string" } } }, required: ["prompt"] },
        },
        ai_actions: { type: "array", items: { type: "object", properties: { title: { type: "string" }, detail: { type: "string" } }, required: ["title", "detail"] } },
        priorities: { type: "array", items: { type: "object", properties: { title: { type: "string" }, detail: { type: "string" } }, required: ["title", "detail"] } },
        deliverables: {
          type: "object",
          properties: { on_page: { type: "number" }, linkedin: { type: "number" }, gmb: { type: "number" }, pr: { type: "number" } },
          description: "Planned counts: website articles, LinkedIn articles, Google Business Profile posts, press releases.",
        },
        replace_draft: { type: "boolean", description: "Replace an existing DRAFT for the month (only after the user agreed)." },
      },
      required: ["month", "focus"],
    },
  },
];

export function toolsFor(access: CreamAccess): Anthropic.Tool[] {
  return TOOL_DEFS.filter(
    (tool) => tool.access === "all" || (tool.access === "admin" && access.isAdmin) || (tool.access === "expense" && access.hasExpenseAccess),
  ).map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.input_schema }));
}

export const TOOL_LABELS: Record<string, string> = {
  search_deals: "Looking through Deals",
  search_projects: "Looking through Projects",
  search_tasks: "Looking through tasks",
  search_companies: "Looking through Companies",
  get_company: "Opening the company",
  get_brand_profile: "Reading the brand profile",
  search_people: "Looking through People",
  search_staff: "Looking through the team",
  staff_leave: "Checking the Holiday Tracker",
  search_finance_documents: "Looking through quotations and invoices",
  finance_summary: "Adding up the finance figures",
  search_expenses: "Looking through Expenses",
  get_seo_client: "Opening the SEO & GEO client",
  get_seo_report: "Reading the SEO & GEO report",
  get_seo_analytics: "Reading Search Console and Analytics",
  get_seo_articles: "Reading the Articles tab",
  get_seo_strategy: "Reading the strategy",
  save_seo_strategy_draft: "Creating the draft strategy in Cream",
};

type Input = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const limitOf = (value: unknown) => Math.min(Math.max(Number(value) || 25, 1), MAX_ROWS);
/** Strips characters that would break a PostgREST or() filter. */
const safe = (value: string) => value.replace(/[%,()*\\]/g, " ").trim();
const one = <T,>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);

async function paidByInvoice(ids: string[]) {
  const paid = new Map<string, number>();
  for (let index = 0; index < ids.length; index += 200) {
    const { data } = await supabaseAdmin.from("invoice_payments").select("invoice_id, amount").in("invoice_id", ids.slice(index, index + 200));
    for (const row of (data ?? []) as Array<{ invoice_id: string; amount: number }>) {
      paid.set(row.invoice_id, (paid.get(row.invoice_id) ?? 0) + Number(row.amount || 0));
    }
  }
  return paid;
}


const MONTH = /^\d{4}-\d{2}$/;
const thisMonth = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }).slice(0, 7);
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

type SeoClient = { id: string; name: string; company: string | null };

/** Finds one SEO & GEO client (social_projects with service "seo") by id, its own name, or its company's name. */
async function resolveSeoClient(input: Input): Promise<{ client: SeoClient } | { error: string; matches?: string[] }> {
  const select = "id, name, calendar_name, company:companies(name)";
  const shape = (row: Record<string, unknown>): SeoClient => ({
    id: row.id as string,
    name: (row.calendar_name as string | null) || (row.name as string),
    company: (one(row.company as { name: string } | { name: string }[] | null)?.name as string | undefined) ?? null,
  });
  const id = str(input.client_id);
  if (id) {
    const { data } = await supabaseAdmin.from("social_projects").select(select).eq("id", id).eq("service", "seo").maybeSingle();
    return data ? { client: shape(data as Record<string, unknown>) } : { error: "No SEO & GEO client with that id." };
  }
  const name = str(input.name);
  if (!name) return { error: "Give the client's name." };
  const q = safe(name);
  const [own, companies] = await Promise.all([
    supabaseAdmin.from("social_projects").select(select).eq("service", "seo").or(`name.ilike.%${q}%,calendar_name.ilike.%${q}%`).limit(10),
    supabaseAdmin.from("companies").select("id").or(`name.ilike.%${q}%,legal_name.ilike.%${q}%`).limit(20),
  ]);
  const companyIds = ((companies.data ?? []) as { id: string }[]).map((row) => row.id);
  const viaCompany = companyIds.length
    ? (await supabaseAdmin.from("social_projects").select(select).eq("service", "seo").in("company_id", companyIds).limit(10)).data ?? []
    : [];
  const all = new Map<string, SeoClient>();
  for (const row of [...(own.data ?? []), ...viaCompany] as Record<string, unknown>[]) all.set(row.id as string, shape(row));
  const list = [...all.values()];
  if (!list.length) return { error: `No SEO & GEO client matching "${name}".` };
  const lower = name.toLowerCase();
  const exact = list.find((c) => c.name.toLowerCase() === lower) ?? list.find((c) => (c.company ?? "").toLowerCase() === lower) ?? list.find((c) => c.name.toLowerCase().startsWith(lower));
  if (exact || list.length === 1) return { client: exact ?? list[0] };
  return { error: `Several SEO & GEO clients match "${name}". Say which one.`, matches: list.map((c) => c.name) };
}

/** Months of SEO reports for a client, newest first, marked presented or draft. */
async function seoReports(clientId: string) {
  const { data } = await supabaseAdmin.from("social_reports").select("report_month, kpi_data").eq("project_id", clientId).order("report_month", { ascending: false });
  return ((data ?? []) as { report_month: string; kpi_data: Record<string, unknown> | null }[]).map((row) => ({
    month: row.report_month.slice(0, 7),
    title: (row.kpi_data?.title as string | undefined) ?? null,
    presented: row.kpi_data?.draft !== true,
  }));
}

type Term = { q: string; c: number; i: number; p: number; ctr?: number };
const term = (t: Term) => ({ search: t.q, clicks: t.c, impressions: t.i, position: Math.round(t.p * 10) / 10 });

export async function runTool(name: string, input: Input, access: CreamAccess): Promise<unknown> {
  const tool = TOOL_DEFS.find((item) => item.name === name);
  if (!tool) return { error: `Unknown tool ${name}.` };
  if ((tool.access === "admin" && !access.isAdmin) || (tool.access === "expense" && !access.hasExpenseAccess)) {
    return { error: "This information is not available to your Cream account." };
  }

  switch (name) {
    case "save_seo_strategy_draft": {
      const found = await resolveSeoClient(input);
      if ("error" in found) return found;
      const month = str(input.month);
      if (!month || !MONTH.test(month)) return { error: "Give the strategy month as YYYY-MM." };
      const focus = str(input.focus);
      if (!focus) return { error: "The strategy needs a focus." };
      const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
      const list = <T,>(value: unknown) => (Array.isArray(value) ? (value as T[]) : []);
      const pairs = (value: unknown) =>
        list<{ title?: unknown; detail?: unknown }>(value)
          .map((row) => ({ title: String(row?.title ?? "").trim(), detail: String(row?.detail ?? "").trim() }))
          .filter((row) => row.title);
      const given = new Map(list<{ key?: string; baseline?: unknown; target?: unknown }>(input.targets).map((t) => [t.key, t]));
      const aiGiven = new Map(list<{ key?: string; baseline?: unknown; target?: unknown; out_of?: unknown }>(input.ai_targets).map((t) => [t.key, t]));
      const countries = (input.countries ?? {}) as { priority?: unknown; secondary?: unknown };
      const names = (value: unknown) => list<unknown>(value).map((n) => String(n).trim()).filter(Boolean);
      const deliverables = (input.deliverables ?? {}) as Record<string, unknown>;
      const data: StrategyData = {
        basedOn: str(input.based_on) && MONTH.test(str(input.based_on) as string) ? (str(input.based_on) as string) : null,
        focus,
        countries: { priority: names(countries.priority), secondary: names(countries.secondary) },
        targets: TARGET_METRICS.map((m) => ({ ...m, baseline: num(given.get(m.key)?.baseline), target: num(given.get(m.key)?.target) })),
        ai: {
          targets: AI_TARGET_METRICS.map((m) => ({ ...m, baseline: num(aiGiven.get(m.key)?.baseline), target: num(aiGiven.get(m.key)?.target), outOf: num(aiGiven.get(m.key)?.out_of) })),
          questions: list<{ prompt?: unknown; named?: unknown; competitors?: unknown }>(input.ai_questions)
            .map((q) => ({ prompt: String(q?.prompt ?? "").trim(), named: typeof q?.named === "boolean" ? q.named : null, competitors: names(q?.competitors) }))
            .filter((q) => q.prompt),
          actions: pairs(input.ai_actions),
        },
        priorities: pairs(input.priorities),
        deliverables: { on_page: num(deliverables.on_page), linkedin: num(deliverables.linkedin), gmb: num(deliverables.gmb), pr: num(deliverables.pr) },
      };
      const link = `/seo/${found.client.id}/strategy/${month}`;
      const { data: existing } = await supabaseAdmin.from("seo_strategies").select("id, status").eq("project_id", found.client.id).eq("month", `${month}-01`).maybeSingle();
      if (existing?.status === "published") return { error: `The ${month} strategy is already published to the client. Edit it in Cream instead.`, link };
      if (existing && input.replace_draft !== true) return { error: `There is already a draft strategy for ${month}. Ask the user whether to replace it.`, link };
      const title = strategyTitle(found.client.company || found.client.name, month);
      const write = existing
        ? await supabaseAdmin.from("seo_strategies").update({ title, data, updated_at: new Date().toISOString() }).eq("id", existing.id)
        : await supabaseAdmin.from("seo_strategies").insert({ project_id: found.client.id, month: `${month}-01`, title, status: "draft", data, created_by_user_id: access.userId });
      if (write.error) return { error: `Could not save the draft: ${write.error.message}` };
      return { saved: true, status: "draft", replaced: Boolean(existing), title, link, note: "Tell the user the draft is ready for editing or publishing, with this link as a markdown link." };
    }

    case "get_seo_client": {
      const found = await resolveSeoClient(input);
      if ("error" in found) return found;
      const { client } = found;
      const [{ data: settings }, { data: project }, reports, { data: strategies }] = await Promise.all([
        supabaseAdmin.from("seo_report_settings").select("website, gsc_property, ga4_property_id, competitors, tracked_searches, ai_prompts").eq("client_id", client.id).maybeSingle(),
        supabaseAdmin.from("social_projects").select("article_targets, status").eq("id", client.id).maybeSingle(),
        seoReports(client.id),
        supabaseAdmin.from("seo_strategies").select("month, status, title").eq("project_id", client.id).order("month", { ascending: false }),
      ]);
      const targets = (project?.article_targets as Record<string, unknown> | null) ?? {};
      const now = thisMonth();
      return {
        client: { id: client.id, name: client.name, company: client.company, status: project?.status ?? null },
        website: settings?.website ?? null,
        connected: { search_console: Boolean(settings?.gsc_property), analytics: Boolean(settings?.ga4_property_id) },
        competitors: settings?.competitors ?? [],
        tracked_searches: settings?.tracked_searches ?? [],
        ai_questions: settings?.ai_prompts ?? [],
        article_targets: Object.fromEntries(Object.entries(targets).filter(([month]) => month >= now).sort()),
        reports,
        latest_presented_report: reports.find((report) => report.presented)?.month ?? null,
        strategies: ((strategies ?? []) as { month: string; status: string; title: string | null }[]).map((row) => ({ month: row.month.slice(0, 7), status: row.status, title: row.title })),
      };
    }

    case "get_seo_report": {
      const found = await resolveSeoClient(input);
      if ("error" in found) return found;
      const reports = await seoReports(found.client.id);
      const asked = str(input.month);
      const month = asked && MONTH.test(asked) ? asked : reports.find((report) => report.presented)?.month;
      if (!month) return { client: found.client.name, error: "This client has no presented report yet.", reports };
      const entry = reports.find((report) => report.month === month);
      const { model, narrative, website } = await loadReport(found.client.id, month);
      return {
        client: found.client.name,
        website,
        month,
        report: entry ? { title: entry.title, presented: entry.presented } : { note: "No report has been created for this month; these are the month's pulled figures." },
        compared_with: model.prev,
        partial_month: model.partial,
        // [month before, this month] for each figure.
        totals: model.glance,
        six_months: model.six,
        countries: model.countries,
        top_searches: model.topTerms.map((t) => ({ ...term(t), before: t.before ? Math.round(t.before.p * 10) / 10 : null, brand: t.brand, arabic: t.arabic })),
        new_searches: { count: model.newTermCount, in_top10: model.newTermsTop10, arabic: model.newTermsArabic, top: model.newTerms.map(term) },
        climbers: model.climbers,
        slipped: model.slipped,
        top_pages: model.topPages.map((p) => ({ page: p.url, clicks: p.c, impressions: p.i, position: p.p === undefined ? null : Math.round(p.p * 10) / 10, impressions_before: p.before?.i ?? null })),
        tracked_searches: model.tracked,
        question_searches: model.askedSearches.slice(0, 20).map(term),
        ai: {
          totals: model.ai?.totals ?? null,
          before: model.aiBefore?.totals ?? null,
          top_queries: model.aiQueries.slice(0, 15).map(term),
          // The AI questions: whether each answer named the business, and which competitors it named (answer text left out).
          questions: (model.aiAnswers?.answers ?? []).map((a) => ({ engine: a.engine, question: a.prompt, named_the_business: a.named, competitors_named: a.competitorsNamed })),
          citations_total: model.citations?.total ?? null,
          citations_before: model.citationsBefore?.total ?? null,
        },
        leads_and_clicks: model.traffic ? { leads: model.traffic.leads, website_clicks: model.traffic.websiteClicks, sessions: model.traffic.totals } : null,
        articles_delivered: model.deliverables.map((a) => ({ title: a.title, date: a.scheduled_date, type: a.content_type })),
        article_target: model.target,
        written_summary: narrative ? { summary: narrative.summary, bottom_line: narrative.bottomLine, findings: narrative.findings, priorities: narrative.priorities, focus: narrative.focus } : null,
      };
    }

    case "get_seo_analytics": {
      const found = await resolveSeoClient(input);
      if ("error" in found) return found;
      const days = Math.min(Math.max(Number(input.days) || 30, 7), 180);
      // Search Console runs about two days behind, so the period ends two days ago.
      const to = new Date(Date.now() - 2 * 86_400_000);
      const from = new Date(to.getTime() - (days - 1) * 86_400_000);
      const { status, body } = await liveSeoAnalytics(found.client.id, isoDay(from), isoDay(to));
      if (status !== 200) return { client: found.client.name, error: body.error ?? "Could not read the figures." };
      const cur = body.current as Record<string, unknown>;
      const prev = body.previous as Record<string, unknown>;
      const curTerms = (cur.terms as Term[] | undefined) ?? [];
      const prevTerms = new Map(((prev.terms as Term[] | undefined) ?? []).map((t) => [t.q, t]));
      const fresh = curTerms.filter((t) => !prevTerms.has(t.q)).sort((a, b) => b.i - a.i);
      const arabic = /[\u0600-\u06FF]/;
      return {
        client: found.client.name,
        period: { from: body.from, to: body.to, previous_from: body.previousFrom, previous_to: body.previousTo },
        connected: body.connected,
        problems: body.errors,
        search: { now: (cur.search as unknown) ?? null, before: (prev.search as unknown) ?? null },
        google_ai_features: { now: cur.ai ?? null, before: prev.ai ?? null },
        traffic: { now: cur.traffic ?? null, before: prev.traffic ?? null },
        ai_assistant_visits: { now: cur.aiReferrals ?? null, before: prev.aiReferrals ?? null },
        countries: ((cur.countries as Record<string, unknown>[] | undefined) ?? []).slice(0, 15),
        top_searches: curTerms.slice(0, 50).map((t) => ({ ...term(t), before: prevTerms.get(t.q)?.p ?? null })),
        new_searches: { count: fresh.length, arabic: fresh.filter((t) => arabic.test(t.q)).length, top: fresh.slice(0, 30).map(term) },
        question_and_ai_style_searches: ((cur.aiStyle as Term[] | undefined) ?? []).slice(0, 25).map(term),
        top_pages: ((cur.pages as { url: string; c: number; i: number; p: number }[] | undefined) ?? []).slice(0, 25).map((p) => ({ page: p.url, clicks: p.c, impressions: p.i, position: Math.round(p.p * 10) / 10 })),
        ai_feature_pages: ((cur.aiPages as unknown[] | undefined) ?? []).slice(0, 10),
      };
    }

    case "get_seo_articles": {
      const found = await resolveSeoClient(input);
      if ("error" in found) return found;
      const asked = str(input.month);
      const month = asked && MONTH.test(asked) ? asked : thisMonth();
      const [year, mon] = month.split("-").map(Number);
      const next = `${mon === 12 ? year + 1 : year}-${String(mon === 12 ? 1 : mon + 1).padStart(2, "0")}`;
      const [{ data: rows }, { data: project }] = await Promise.all([
        supabaseAdmin
          .from("website_blogs")
          .select("title, title_ar, scheduled_date, status, content_type, publication_type, platforms, live_url, linkedin_url, gbp_post_url, press_url, indexing_confirmed_at")
          .eq("project_id", found.client.id)
          .gte("scheduled_date", `${month}-01`)
          .lt("scheduled_date", `${next}-01`)
          .order("scheduled_date"),
        supabaseAdmin.from("social_projects").select("article_targets").eq("id", found.client.id).maybeSingle(),
      ]);
      const articles = (rows ?? []) as Record<string, unknown>[];
      const monthTargets = ((project?.article_targets as Record<string, unknown> | null)?.[month] as Record<string, number> | undefined) ?? null;
      // No target for the month: the latest strategy up to this month sets the number of deliverables.
      const { data: lastStrategy } = monthTargets
        ? { data: null }
        : await supabaseAdmin.from("seo_strategies").select("month, data").eq("project_id", found.client.id).lte("month", `${month}-01`).order("month", { ascending: false }).limit(1).maybeSingle();
      const fallback = (lastStrategy?.data as { deliverables?: Record<string, number | null> } | null)?.deliverables ?? null;

      const planned = {
        on_page: articles.filter((a) => (Array.isArray(a.platforms) && (a.platforms as string[]).includes("website")) || (a.content_type === "on_page" && !(a.platforms as string[] | null)?.length)).length,
        linkedin: articles.filter((a) => Array.isArray(a.platforms) && (a.platforms as string[]).includes("linkedin")).length,
        gmb: articles.filter((a) => Array.isArray(a.platforms) && (a.platforms as string[]).includes("google_business_profile")).length,
        pr: articles.filter((a) => a.content_type === "press_release").length,
      };
      // Same as the Articles tab: a saved target wins; otherwise the articles planned for the month are the target.
      // Only an empty month falls back to the latest strategy's deliverables.
      const required: Record<string, number | null> | null = monthTargets ?? (articles.length ? planned : fallback);
      return {
        client: found.client.name,
        month,
        targets: monthTargets,
        deliverables_required: required,
        deliverables_source: monthTargets
          ? "the month's targets on the Articles tab"
          : articles.length
            ? "the Articles tab target (the articles planned for the month)"
            : fallback
              ? `nothing planned yet; the ${String(lastStrategy?.month).slice(0, 7)} strategy's deliverables`
              : "none set",
        planned,
        // How many more of each the month needs; suggest no more than this.
        still_needed: required ? Object.fromEntries(Object.entries(planned).map(([key, count]) => [key, Math.max(0, Number(required[key] ?? 0) - count)])) : null,
        count: articles.length,
        by_status: articles.reduce<Record<string, number>>((acc, a) => ({ ...acc, [String(a.status)]: (acc[String(a.status)] ?? 0) + 1 }), {}),
        articles: articles.map((a) => ({
          title: a.title,
          title_arabic: a.title_ar,
          date: a.scheduled_date,
          status: a.status,
          type: a.content_type ?? a.publication_type,
          platforms: a.platforms,
          live: a.live_url,
          linkedin: a.linkedin_url,
          google_business_profile: a.gbp_post_url,
          press_release: a.press_url,
          indexed: Boolean(a.indexing_confirmed_at),
        })),
      };
    }

    case "get_seo_strategy": {
      const found = await resolveSeoClient(input);
      if ("error" in found) return found;
      const asked = str(input.month);
      let query = supabaseAdmin.from("seo_strategies").select("month, title, status, data, updated_at").eq("project_id", found.client.id);
      query = asked && MONTH.test(asked) ? query.eq("month", `${asked}-01`) : query.order("month", { ascending: false }).limit(1);
      const { data } = await query.maybeSingle();
      if (!data) return { client: found.client.name, error: asked ? `No strategy for ${asked}.` : "This client has no strategy yet." };
      return { client: found.client.name, month: (data.month as string).slice(0, 7), title: data.title, status: data.status, updated: data.updated_at, strategy: data.data };
    }

    case "search_deals": {
      let query = supabaseAdmin
        .from("campaign_form_submissions")
        .select("id, lead_name, email, website, lead_status, pipeline, amount, close_date, created_at, assigned_user_id, form_slug, company_id")
        .order("created_at", { ascending: false })
        .limit(limitOf(input.limit));
      const text = str(input.query);
      if (text) query = query.or(`lead_name.ilike.%${safe(text)}%,email.ilike.%${safe(text)}%,website.ilike.%${safe(text)}%`);
      if (str(input.stage)) query = query.eq("lead_status", str(input.stage) as string);
      if (input.assigned_to_me === true) query = query.eq("assigned_user_id", access.userId);
      if (str(input.created_from)) query = query.gte("created_at", str(input.created_from) as string);
      if (str(input.created_to)) query = query.lte("created_at", `${str(input.created_to)}T23:59:59`);
      const { data, error } = await query;
      if (error) return { error: error.message };
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const userIds = [...new Set(rows.map((row) => row.assigned_user_id).filter(Boolean))] as string[];
      const companyIds = [...new Set(rows.map((row) => row.company_id).filter(Boolean))] as string[];
      const [{ data: users }, { data: companies }] = await Promise.all([
        userIds.length ? supabaseAdmin.from("users").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [] }),
        companyIds.length ? supabaseAdmin.from("companies").select("id, name").in("id", companyIds) : Promise.resolve({ data: [] }),
      ]);
      const userName = new Map(((users ?? []) as Array<{ id: string; full_name: string | null }>).map((user) => [user.id, user.full_name]));
      const companyName = new Map(((companies ?? []) as Array<{ id: string; name: string }>).map((company) => [company.id, company.name]));
      return rows.map((row) => ({
        lead: row.lead_name,
        email: row.email,
        website: row.website,
        stage: row.lead_status,
        pipeline: row.pipeline,
        amount: row.amount,
        close_date: row.close_date,
        created: row.created_at,
        owner: row.assigned_user_id ? userName.get(row.assigned_user_id as string) ?? "Unknown" : "Unassigned",
        company: row.company_id ? companyName.get(row.company_id as string) ?? null : null,
        source_form: row.form_slug,
      }));
    }

    case "search_projects": {
      let query = supabaseAdmin
        .from("projects")
        .select("id, name, status, pipeline, project_type, project_types, value, start_date, due_date, created_at, is_archived, company:companies!company_id(name)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (input.include_archived !== true) query = query.eq("is_archived", false);
      if (str(input.status)) query = query.eq("status", str(input.status) as string);
      const { data, error } = await query;
      if (error) return { error: error.message };
      const text = str(input.query)?.toLowerCase();
      return ((data ?? []) as Array<Record<string, unknown>>)
        .map((row) => ({
          project: row.name,
          company: one(row.company as { name: string } | { name: string }[] | null)?.name ?? null,
          status: row.status,
          pipeline: row.pipeline,
          type: row.project_type,
          types: row.project_types,
          start: row.start_date,
          due: row.due_date,
          archived: row.is_archived,
          ...(access.isAdmin ? { value: row.value } : {}),
        }))
        .filter((row) => !text || `${row.project} ${row.company ?? ""}`.toLowerCase().includes(text))
        .slice(0, limitOf(input.limit));
    }

    case "search_tasks": {
      let query = supabaseAdmin
        .from("tasks")
        .select("name, content, status, priority, activity_date, assigned_user_name, created_by_name, project:projects(name)")
        .order("activity_date", { ascending: false })
        .limit(limitOf(input.limit));
      if (!access.isAdmin) {
        query = query.eq("assigned_user_id", access.userId);
      } else if (str(input.assignee_name)) {
        query = query.ilike("assigned_user_name", `%${safe(str(input.assignee_name) as string)}%`);
      }
      const text = str(input.query);
      if (text) query = query.or(`name.ilike.%${safe(text)}%,content.ilike.%${safe(text)}%`);
      if (str(input.status)) query = query.eq("status", str(input.status) as string);
      if (str(input.due_from)) query = query.gte("activity_date", str(input.due_from) as string);
      if (str(input.due_to)) query = query.lte("activity_date", `${str(input.due_to)}T23:59:59`);
      const { data, error } = await query;
      if (error) return { error: error.message };
      return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        task: row.name,
        details: typeof row.content === "string" ? row.content.replace(/<[^>]+>/g, " ").slice(0, 300) : null,
        status: row.status,
        priority: row.priority,
        date: row.activity_date,
        project: one(row.project as { name: string } | { name: string }[] | null)?.name ?? null,
        assignee: row.assigned_user_name,
        created_by: row.created_by_name,
      }));
    }

    case "search_companies": {
      let query = supabaseAdmin
        .from("companies")
        .select("id, name, legal_name, industry, website, email, phone, town, country, trn, created_at")
        .order("name")
        .limit(limitOf(input.limit));
      const text = str(input.query);
      if (text) query = query.or(`name.ilike.%${safe(text)}%,legal_name.ilike.%${safe(text)}%,website.ilike.%${safe(text)}%,email.ilike.%${safe(text)}%`);
      if (str(input.sector)) query = query.eq("industry", str(input.sector) as string);
      const { data, error } = await query;
      if (error) return { error: error.message };
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const ids = rows.map((row) => row.id as string);
      const { data: contacts } = ids.length ? await supabaseAdmin.from("contacts").select("company_id").in("company_id", ids) : { data: [] };
      const counts = new Map<string, number>();
      for (const contact of (contacts ?? []) as Array<{ company_id: string }>) counts.set(contact.company_id, (counts.get(contact.company_id) ?? 0) + 1);
      return rows.map((row) => ({ ...row, id: undefined, contacts: counts.get(row.id as string) ?? 0 }));
    }

    case "get_brand_profile": {
      let companyId = str(input.company_id);
      if (!companyId && str(input.name)) {
        const q = safe(str(input.name) as string);
        const { data } = await supabaseAdmin.from("companies").select("id, name").ilike("name", `%${q}%`).limit(5);
        let match = ((data ?? []) as Array<{ id: string; name: string }>)[0];
        if (!match) {
          // Calendars can carry the client's own name (e.g. an event brand) under a company.
          const { data: cal } = await supabaseAdmin.from("social_projects").select("company_id, calendar_name, name").or(`calendar_name.ilike.%${q}%,name.ilike.%${q}%`).not("company_id", "is", null).limit(1);
          const row = ((cal ?? []) as Array<{ company_id: string; calendar_name: string | null; name: string }>)[0];
          if (row) match = { id: row.company_id, name: row.calendar_name ?? row.name };
        }
        if (!match) return { error: `No client matching "${input.name}".` };
        companyId = match.id;
      }
      if (!companyId) return { error: "Give a client name or company id." };
      const [{ data: company }, { data: profile }] = await Promise.all([
        supabaseAdmin.from("companies").select("name, website, industry").eq("id", companyId).maybeSingle(),
        supabaseAdmin.from("company_brand_profiles").select("tone, banned_words, audience, offers, key_messages, naming_rules, arabic_notes, ctas, hashtags, links, updated_at").eq("company_id", companyId).maybeSingle(),
      ]);
      if (!company) return { error: "Company not found." };
      if (!profile) return { company, profile: null, note: "This client has no brand profile yet. It can be drafted on the company's Brand profile tab." };
      return { company, profile };
    }
    case "get_company": {
      let companyId = str(input.company_id);
      let alternatives: string[] = [];
      if (!companyId && str(input.name)) {
        const { data } = await supabaseAdmin.from("companies").select("id, name").ilike("name", `%${safe(str(input.name) as string)}%`).limit(5);
        const matches = (data ?? []) as Array<{ id: string; name: string }>;
        if (matches.length === 0) return { error: `No company matching "${input.name}".` };
        const exact = matches.find((match) => match.name.toLowerCase() === (str(input.name) as string).toLowerCase());
        companyId = (exact ?? matches[0]).id;
        // Tell Claude about the other candidates so it can ask which one was meant.
        if (!exact && matches.length > 1) alternatives = matches.slice(1).map((match) => match.name);
      }
      if (!companyId) return { error: "Give a company name or id." };
      const [{ data: company }, { data: people }, { data: projects }] = await Promise.all([
        supabaseAdmin.from("companies").select("name, legal_name, industry, size, website, email, phone, street_address, town, country, trn, notes, created_at").eq("id", companyId).maybeSingle(),
        supabaseAdmin.from("contacts").select("first_name, last_name, job_title, email, mobile, phone, is_primary").or(await companyContactsFilter(supabaseAdmin, companyId)),
        supabaseAdmin.from("projects").select("id, name, status, value, start_date, due_date, is_archived").eq("company_id", companyId),
      ]);
      if (!company) return { error: "Company not found." };
      const projectIds = ((projects ?? []) as Array<{ id: string }>).map((project) => project.id);
      const { data: docs } = projectIds.length
        ? await supabaseAdmin.from("invoices").select("id, invoice_number, invoice_type, status, issue_date, due_date, paid_date, total, currency, project_id").in("project_id", projectIds).order("issue_date", { ascending: false })
        : { data: [] };
      const docRows = (docs ?? []) as Array<Record<string, unknown>>;
      const paid = await paidByInvoice(docRows.map((doc) => doc.id as string));
      return {
        company,
        other_matches: alternatives,
        people: people ?? [],
        projects: ((projects ?? []) as Array<Record<string, unknown>>).map((project) => ({ ...project, id: undefined })),
        quotations_and_invoices: docRows.map((doc) => ({
          number: doc.invoice_number,
          type: doc.invoice_type,
          status: doc.status,
          issued: doc.issue_date,
          due: doc.due_date,
          total: doc.total,
          currency: doc.currency,
          paid: paid.get(doc.id as string) ?? 0,
          balance: doc.invoice_type === "invoice" ? Number(doc.total || 0) - (paid.get(doc.id as string) ?? 0) : null,
        })),
      };
    }

    case "search_people": {
      let companyIds: string[] | null = null;
      if (str(input.company)) {
        const { data } = await supabaseAdmin.from("companies").select("id").ilike("name", `%${safe(str(input.company) as string)}%`).limit(50);
        companyIds = ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
        if (companyIds.length === 0) return [];
      }
      let query = supabaseAdmin
        .from("contacts")
        .select("first_name, last_name, job_title, email, mobile, phone, is_primary, company:companies!company_id(name)")
        .order("first_name")
        .limit(limitOf(input.limit));
      if (companyIds) query = query.in("company_id", companyIds);
      const text = str(input.query);
      if (text) query = query.or(`first_name.ilike.%${safe(text)}%,last_name.ilike.%${safe(text)}%,email.ilike.%${safe(text)}%,job_title.ilike.%${safe(text)}%`);
      const { data, error } = await query;
      if (error) return { error: error.message };
      return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        company: one(row.company as { name: string } | { name: string }[] | null)?.name ?? null,
      }));
    }

    case "search_staff": {
      let query = supabaseAdmin.from("users").select("full_name, email, job_title, office, is_active").order("full_name").limit(limitOf(input.limit));
      if (input.include_left !== true) query = query.eq("is_active", true);
      const text = str(input.query);
      if (text) query = query.or(`full_name.ilike.%${safe(text)}%,email.ilike.%${safe(text)}%,job_title.ilike.%${safe(text)}%`);
      const { data, error } = await query;
      if (error) return { error: error.message };
      return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        name: row.full_name,
        email: row.email,
        job_title: row.job_title ?? null,
        office: row.office === "remote" ? "Remote" : "Main Office (Dubai)",
        still_works_here: row.is_active !== false,
      }));
    }

    case "staff_leave": {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
      const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
      const from = isDate(input.from) ? (input.from as string) : today;
      const to = isDate(input.to) ? (input.to as string) : from;
      // The Holiday Tracker calendar is open to everyone; balances stay with admins (and your own).
      const seesTeam = true;

      type Staff = { id: string; full_name: string | null; email: string | null };
      let people: Staff[] | null = null;
      const text = str(input.person);
      if (text) {
        const { data } = await supabaseAdmin.from("users").select("id, full_name, email").or(`full_name.ilike.%${safe(text)}%,email.ilike.%${safe(text)}%`).limit(10);
        people = (data ?? []) as Staff[];
        if (people.length === 0) return { error: `No staff member matches "${text}".` };
      }
      let ids = people?.map((p) => p.id) ?? null;
      if (!seesTeam) {
        ids = (ids ?? [access.userId]).filter((id) => id === access.userId);
        if (ids.length === 0) return { error: "You can only see your own leave in Cream." };
      }

      const statuses = input.include_pending === true && access.isAdmin ? ["approved", "pending"] : ["approved"];
      let query = supabaseAdmin
        .from("leaves")
        .select("leave_type, start_date, end_date, days_count, status, reason, user:users!leaves_user_id_fkey(full_name, email)")
        .in("status", statuses)
        .lte("start_date", to)
        .gte("end_date", from)
        .order("start_date");
      if (ids) query = query.in("user_id", ids);
      const [{ data, error }, { data: holidays }] = await Promise.all([
        query,
        supabaseAdmin.from("public_holidays").select("name, holiday_date").gte("holiday_date", from).lte("holiday_date", to).order("holiday_date"),
      ]);
      if (error) return { error: error.message };

      const result: Record<string, unknown> = {
        from,
        to,
        weekends: "Saturday and Sunday are not working days at Mutant Media.",
        public_holidays: holidays ?? [],
        on_leave: ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          name: one(row.user as { full_name: string | null } | { full_name: string | null }[] | null)?.full_name ?? null,
          type: row.leave_type,
          start: row.start_date,
          end: row.end_date,
          working_days: row.days_count,
          status: row.status,
          ...(access.isAdmin ? { reason: row.reason ?? null } : {}),
        })),
      };
      if (people) result.matched_staff = people.map((p) => p.full_name || p.email);

      // A single person's balance: admins for anyone, everyone for themselves.
      const balanceFor = people && people.length === 1 ? people[0].id : null;
      if (balanceFor && (access.isAdmin || balanceFor === access.userId)) {
        const year = leaveYearOf(from);
        const [b, policy, remote] = await Promise.all([yearBalance(supabaseAdmin, balanceFor, year), policyFor(supabaseAdmin, year), isRemoteStaff(supabaseAdmin, balanceFor)]);
        const annualTotal = Number(remote ? policy.excalibur_annual_total : policy.standard_annual_total) + b.carry_over;
        const sickTotal = Number(remote ? policy.excalibur_sick_total : policy.standard_sick_total);
        result.balance = {
          year,
          annual: { used: b.annual_used, total: annualTotal, left: Math.max(0, annualTotal - b.annual_used) },
          sick: { used: b.sick_used, total: sickTotal, left: Math.max(0, sickTotal - b.sick_used) },
          lieu_days_approved: b.lieu_used,
          carry_over: b.carry_over,
        };
      }
      return result;
    }

    case "search_finance_documents": {
      let query = supabaseAdmin
        .from("invoices")
        .select("id, invoice_number, invoice_type, status, client_name, issue_date, due_date, paid_date, total, currency, project:projects(name, company:companies(name))")
        .order("issue_date", { ascending: false })
        .limit(limitOf(input.limit));
      const type = str(input.type);
      if (type === "quote" || type === "invoice") query = query.eq("invoice_type", type);
      if (str(input.status)) query = query.eq("status", str(input.status) as string);
      if (str(input.client)) query = query.ilike("client_name", `%${safe(str(input.client) as string)}%`);
      if (str(input.issued_from)) query = query.gte("issue_date", str(input.issued_from) as string);
      if (str(input.issued_to)) query = query.lte("issue_date", str(input.issued_to) as string);
      const { data, error } = await query;
      if (error) return { error: error.message };
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const paid = await paidByInvoice(rows.map((row) => row.id as string));
      return rows.map((row) => {
        const project = one(row.project as { name: string; company: unknown } | null);
        const paidAmount = paid.get(row.id as string) ?? 0;
        return {
          number: row.invoice_number,
          type: row.invoice_type,
          status: row.status,
          client: row.client_name,
          company: one(project?.company as { name: string } | { name: string }[] | null)?.name ?? null,
          project: project?.name ?? null,
          issued: row.issue_date,
          due: row.due_date,
          paid_date: row.paid_date,
          total: row.total,
          currency: row.currency,
          paid: paidAmount,
          balance: row.invoice_type === "invoice" ? Number(row.total || 0) - paidAmount : null,
        };
      });
    }

    case "finance_summary": {
      let query = supabaseAdmin.from("invoices").select("id, invoice_type, status, total, due_date, issue_date");
      if (str(input.issued_from)) query = query.gte("issue_date", str(input.issued_from) as string);
      if (str(input.issued_to)) query = query.lte("issue_date", str(input.issued_to) as string);
      const { data, error } = await query;
      if (error) return { error: error.message };
      const rows = ((data ?? []) as Array<{ id: string; invoice_type: string; status: string; total: number; due_date: string | null }>).filter(
        (row) => row.status !== "cancelled",
      );
      const invoices = rows.filter((row) => row.invoice_type === "invoice");
      const quotes = rows.filter((row) => row.invoice_type === "quote");
      const paid = await paidByInvoice(invoices.map((row) => row.id));
      const today = new Date().toISOString().slice(0, 10);
      let totalPaid = 0;
      let outstanding = 0;
      let overdue = 0;
      let overdueCount = 0;
      for (const invoice of invoices) {
        const received = paid.get(invoice.id) ?? 0;
        const balance = Math.max(Number(invoice.total || 0) - received, 0);
        totalPaid += received;
        outstanding += balance;
        if (balance > 0 && invoice.due_date && invoice.due_date < today) {
          overdue += balance;
          overdueCount += 1;
        }
      }
      return {
        period: { from: str(input.issued_from) ?? "all time", to: str(input.issued_to) ?? "today" },
        currency_note: "Totals add document amounts as stored; Cream bills in AED.",
        quotations: { count: quotes.length, total: quotes.reduce((sum, row) => sum + Number(row.total || 0), 0) },
        invoices: { count: invoices.length, total: invoices.reduce((sum, row) => sum + Number(row.total || 0), 0) },
        paid: totalPaid,
        outstanding,
        overdue: { count: overdueCount, amount: overdue },
        excludes: "Cancelled documents.",
      };
    }

    case "search_expenses": {
      let query = supabaseAdmin
        .from("financial_expenses")
        .select("title, type, other_type, total, includes_vat, expense_date, status")
        .order("expense_date", { ascending: false })
        .limit(limitOf(input.limit));
      const text = str(input.query);
      if (text) query = query.or(`title.ilike.%${safe(text)}%,type.ilike.%${safe(text)}%`);
      // Like the Expenses page: without expense access, only your own requests (My Requests).
      if (!access.hasExpenseAccess) query = query.eq("requested_by", access.userId);
      if (str(input.status)) query = query.eq("status", str(input.status) as string);
      if (str(input.date_from)) query = query.gte("expense_date", str(input.date_from) as string);
      if (str(input.date_to)) query = query.lte("expense_date", str(input.date_to) as string);
      const { data, error } = await query;
      if (error) return { error: error.message };
      const rows = (data ?? []) as Array<{ total: number }>;
      return { rows, total_of_rows: rows.reduce((sum, row) => sum + Number(row.total || 0), 0) };
    }
  }
  return { error: `Unknown tool ${name}.` };
}
