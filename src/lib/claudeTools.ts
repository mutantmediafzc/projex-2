import type Anthropic from "@anthropic-ai/sdk";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { hasLeaveCalendarAccess } from "@/lib/leaveCalendarAccess";
import { yearBalance, policyFor, isRemoteStaff, leaveYearOf } from "@/lib/leaveYearBalances";

/**
 * Read-only Cream lookups for the Claude tab.
 *
 * Every tool runs server-side with the service role, so the access rules of the
 * Cream UI are enforced here explicitly (same rules as the sidebar and pages):
 * - Everyone: deals (LMS), projects (without values), their own tasks, their own expense requests.
 * - Admins: people, companies, quotations, invoices, finance totals, project values, anyone's tasks.
 * - Super Admins and people with expense access: everyone's expenses.
 * Nothing here writes to the database.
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

export async function runTool(name: string, input: Input, access: CreamAccess): Promise<unknown> {
  const tool = TOOL_DEFS.find((item) => item.name === name);
  if (!tool) return { error: `Unknown tool ${name}.` };
  if ((tool.access === "admin" && !access.isAdmin) || (tool.access === "expense" && !access.hasExpenseAccess)) {
    return { error: "This information is not available to your Cream account." };
  }

  switch (name) {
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
        .select("id, name, status, pipeline, project_type, project_types, value, start_date, due_date, created_at, is_archived, company:companies(name)")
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
        supabaseAdmin.from("contacts").select("first_name, last_name, job_title, email, mobile, phone, is_primary").eq("company_id", companyId),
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
        .select("first_name, last_name, job_title, email, mobile, phone, is_primary, company:companies(name)")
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
      // Same rule as the Holiday Tracker calendar: admins and calendar viewers see the team, others only themselves.
      const seesTeam = access.isAdmin || hasLeaveCalendarAccess(access.userId);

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
      const balanceFor = people && people.length === 1 ? people[0].id : !seesTeam ? access.userId : null;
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
