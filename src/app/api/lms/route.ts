import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { linkedCompaniesByContact } from "@/lib/contactCompanies";
import { addContactToBrevoList } from "@/lib/brevo";
import { DEAL_STAGE_KEYS, LOST_REASONS, type DealStage } from "@/lib/dealStages";
import { sendDealStageToMeta } from "@/lib/dealMetaWebhook";
import { notifyDealWon, notifyNewDeal } from "@/lib/dealNotifications";

const LEAD_STATUSES = DEAL_STAGE_KEYS;

const TASK_TYPES = [
  "todo",
  "email",
  "call",
  "whatsapp",
  "online_meeting",
  "in_person_meeting",
  "lunch",
  "deadline",
] as const;
const TASK_PRIORITIES = ["low", "medium", "high"] as const;
const TASK_STATUSES = ["in_progress", "completed"] as const;

type LeadStatus = DealStage;

async function authenticate(request: NextRequest) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}

type LmsTaskRow = {
  id: string;
  lead_submission_id: string | null;
  name: string | null;
  content: string | null;
  content_saved_at?: string | null;
  status: string | null;
  priority: string | null;
  type: string | null;
  activity_date: string | null;
  reminder_enabled: boolean | null;
  created_at: string | null;
  created_by_name: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
};

type LmsTaskHistoryRow = {
  id: string;
  task_id: string;
  action_type: string | null;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by_name: string | null;
  created_at: string | null;
};

/** Long id lists make the request URL too long, so look them up in batches, all at once. */
async function selectInChunks<T>(
  ids: string[],
  query: (chunk: string[]) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ data: T[]; error: unknown }> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const results = await Promise.all(chunks.map((chunk) => query(chunk)));
  const failed = results.find((r) => r.error);
  if (failed) return { data: [], error: failed.error };
  return { data: results.flatMap((r) => (r.data as T[] | null) ?? []), error: null };
}

/** Supabase returns at most 1,000 rows per request, so page through bigger tables. */
async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ data: T[]; error: unknown }> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) return { data: rows, error };
    const batch = (data as T[] | null) ?? [];
    rows.push(...batch);
    if (batch.length < 1000) return { data: rows, error: null };
  }
}

function groupBy<T, K extends keyof T>(rows: T[], key: K) {
  const map = new Map<unknown, T[]>();
  for (const row of rows) {
    const list = map.get(row[key]);
    if (list) list.push(row);
    else map.set(row[key], [row]);
  }
  return map;
}

const LEAD_COLUMNS =
  "id, form_slug, source_url, website, email, questionnaire, metadata, created_at, lead_status, lead_status_updated_at, assigned_user_id, assigned_at, lead_name, contact_id, company_id, pipeline, amount, close_date, lost_reason, brevo_deal_id";
const TASK_COLUMNS =
  "id, lead_submission_id, name, content, content_saved_at, completed_at, updated_at, updated_by_name, status, priority, type, activity_date, reminder_enabled, created_at, created_by_name, assigned_user_id, assigned_user_name";
const HISTORY_COLUMNS =
  "id, submission_id, from_status, to_status, event_type, assigned_user_id, assigned_user_name, changed_by_email, changed_at";

/**
 * Deals data. Every query runs at the same time (they used to run one after another, which made
 * the page wait 8-10 seconds). `?id=` returns just that deal, for opening a single deal fast.
 */
export async function GET(request: NextRequest) {
  const dealId = request.nextUrl.searchParams.get("id");
  const one = typeof dealId === "string" && /^[0-9a-f-]{36}$/i.test(dealId);

  const [
    user,
    leadsResult,
    usersResult,
    historyResult,
    contactsResult,
    companiesResult,
    tasksResult,
    notesResult,
  ] = await Promise.all([
    authenticate(request),
    one
      ? supabaseAdmin.from("campaign_form_submissions").select(LEAD_COLUMNS).eq("id", dealId)
      : selectAll<Record<string, unknown>>((from, to) =>
          supabaseAdmin.from("campaign_form_submissions").select(LEAD_COLUMNS).order("created_at", { ascending: false }).range(from, to),
        ),
    supabaseAdmin.from("users").select("id, full_name, email").order("full_name"),
    one
      ? supabaseAdmin.from("campaign_lead_status_history").select(HISTORY_COLUMNS).eq("submission_id", dealId).order("changed_at", { ascending: false })
      : selectAll<Record<string, unknown>>((from, to) =>
          supabaseAdmin.from("campaign_lead_status_history").select(HISTORY_COLUMNS).order("changed_at", { ascending: false }).range(from, to),
        ),
    selectAll<Record<string, unknown>>((from, to) =>
      supabaseAdmin.from("contacts").select("id, company_id, first_name, last_name, email").order("first_name").range(from, to),
    ),
    selectAll<Record<string, unknown>>((from, to) => supabaseAdmin.from("companies").select("id, name, legal_name").order("name").range(from, to)),
    one
      ? supabaseAdmin.from("tasks").select(TASK_COLUMNS).eq("lead_submission_id", dealId)
      : selectAll<LmsTaskRow>((from, to) =>
          supabaseAdmin.from("tasks").select(TASK_COLUMNS).not("lead_submission_id", "is", null).order("id").range(from, to),
        ),
    one
      ? supabaseAdmin.from("deal_notes").select("id, submission_id, body, author_name, created_at").eq("submission_id", dealId).order("created_at", { ascending: false })
      : selectAll<Record<string, unknown>>((from, to) =>
          supabaseAdmin.from("deal_notes").select("id, submission_id, body, author_name, created_at").order("created_at", { ascending: false }).range(from, to),
        ),
  ]);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    leadsResult.error ||
    usersResult.error ||
    historyResult.error ||
    contactsResult.error ||
    companiesResult.error ||
    tasksResult.error
  ) {
    console.error("Unable to load LMS data", {
      leads: leadsResult.error,
      users: usersResult.error,
      history: historyResult.error,
      contacts: contactsResult.error,
      companies: companiesResult.error,
      tasks: tasksResult.error,
    });
    return NextResponse.json({ error: "Unable to load leads" }, { status: 500 });
  }
  if (notesResult.error) console.error("Unable to load deal notes", notesResult.error);

  const taskRows = ((tasksResult.data ?? []) as LmsTaskRow[]).sort((a, b) =>
    String(a.activity_date ?? "").localeCompare(String(b.activity_date ?? "")),
  );
  const taskHistoryResult = await selectInChunks<LmsTaskHistoryRow>(
    taskRows.map((task) => task.id),
    (ids) =>
      supabaseAdmin
        .from("task_history")
        .select("id, task_id, action_type, field_name, old_value, new_value, changed_by_name, created_at")
        .in("task_id", ids),
  );
  if (taskHistoryResult.error) {
    console.error("Unable to load LMS task history", taskHistoryResult.error);
    return NextResponse.json({ error: "Unable to load lead task history" }, { status: 500 });
  }
  taskHistoryResult.data.sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));

  const historyByTask = groupBy(taskHistoryResult.data, "task_id");
  const tasksByLead = groupBy(
    taskRows.map((task) => ({ ...task, history: historyByTask.get(task.id) ?? [] })),
    "lead_submission_id",
  );
  const notesByLead = groupBy((notesResult.data ?? []) as Record<string, unknown>[], "submission_id");
  const historyByLead = groupBy((historyResult.data ?? []) as Record<string, unknown>[], "submission_id");

  const linkedCompanies = await linkedCompaniesByContact(supabaseAdmin);
  const leads = ((leadsResult.data ?? []) as Record<string, unknown>[]).map((lead) => ({
    ...lead,
    notes: notesByLead.get(lead.id) ?? [],
    status_history: historyByLead.get(lead.id) ?? [],
    tasks: tasksByLead.get(lead.id) ?? [],
  }));
  return NextResponse.json({
    leads,
    users: usersResult.data,
    contacts: ((contactsResult.data ?? []) as Record<string, unknown>[]).map((contact) => ({
      ...contact,
      // A person can work with several companies: their main one first, then the others.
      company_ids: [contact.company_id, ...(linkedCompanies.get(contact.id as string) ?? [])].filter(Boolean),
    })),
    companies: companiesResult.data,
  });
}

export async function POST(request: NextRequest) {
  const currentUser = await authenticate(request);
  if (!currentUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    action?: unknown;
    leadId?: unknown;
    taskType?: unknown;
    status?: unknown;
    name?: unknown;
    dueDate?: unknown;
    dueTime?: unknown;
    priority?: unknown;
    notes?: unknown;
    assignedUserId?: unknown;
    reminder?: unknown;
    leadName?: unknown;
    contactId?: unknown;
    newContactFirstName?: unknown;
    newContactLastName?: unknown;
    newContactEmail?: unknown;
    createNewContact?: unknown;
    companyId?: unknown;
    newCompanyName?: unknown;
    pipeline?: unknown;
    leadStatus?: unknown;
    amount?: unknown;
    closeDate?: unknown;
    createTask?: unknown;
    noteId?: unknown;
    taskId?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.action === "add_note") {
    const text = typeof body.notes === "string" ? body.notes.trim() : "";
    if (typeof body.leadId !== "string" || !body.leadId || !text) {
      return NextResponse.json({ error: "Write a note first." }, { status: 422 });
    }
    const { data: author } = await supabaseAdmin.from("users").select("full_name, email").eq("id", currentUser.id).maybeSingle();
    const { data: note, error: noteError } = await supabaseAdmin
      .from("deal_notes")
      .insert({ submission_id: body.leadId, body: text, author_id: currentUser.id, author_name: author?.full_name || author?.email || currentUser.email || null })
      .select("id, submission_id, body, author_name, created_at")
      .single();
    if (noteError || !note) {
      console.error("Unable to add deal note", noteError);
      return NextResponse.json({ error: "Unable to add the note." }, { status: 500 });
    }
    return NextResponse.json({ note }, { status: 201 });
  }

  if (body.action === "delete_note") {
    if (typeof body.noteId !== "string" || !body.noteId) {
      return NextResponse.json({ error: "Pick a note to delete." }, { status: 422 });
    }
    const { error: deleteError } = await supabaseAdmin.from("deal_notes").delete().eq("id", body.noteId);
    if (deleteError) {
      console.error("Unable to delete deal note", deleteError);
      return NextResponse.json({ error: "Unable to delete the note." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "delete_task") {
    if (typeof body.taskId !== "string" || !body.taskId) {
      return NextResponse.json({ error: "Pick a task to delete." }, { status: 422 });
    }
    // Only deal tasks are deleted here.
    const { data: deleted, error: deleteError } = await supabaseAdmin
      .from("tasks")
      .delete()
      .eq("id", body.taskId)
      .not("lead_submission_id", "is", null)
      .select("id");
    if (deleteError) {
      console.error("Unable to delete deal task", deleteError);
      return NextResponse.json({ error: "Unable to delete the task." }, { status: 500 });
    }
    if (!deleted?.length) return NextResponse.json({ error: "That task wasn't found on a deal." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "create_lead") {
    if (typeof body.leadName !== "string" || !body.leadName.trim()) {
      return NextResponse.json(
        { error: "Lead name is required" },
        { status: 422 },
      );
    }
    if (!LEAD_STATUSES.includes(body.leadStatus as LeadStatus)) {
      return NextResponse.json(
        { error: "A valid deal stage is required" },
        { status: 422 },
      );
    }
    if (typeof body.pipeline !== "string" || !body.pipeline.trim()) {
      return NextResponse.json(
        { error: "Pipeline is required" },
        { status: 422 },
      );
    }
    if (typeof body.assignedUserId !== "string" || !body.assignedUserId) {
      return NextResponse.json(
        { error: "Deal owner is required" },
        { status: 422 },
      );
    }
    const amount = Number(body.amount ?? 0);
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json(
        { error: "Amount must be zero or greater" },
        { status: 422 },
      );
    }

    let contact: {
      id: string;
      company_id: string | null;
      email: string | null;
    } | null = null;
    if (typeof body.contactId === "string" && body.contactId) {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("id, company_id, email")
        .eq("id", body.contactId)
        .maybeSingle();
      if (!data)
        return NextResponse.json(
          { error: "Contact was not found" },
          { status: 422 },
        );
      contact = data;
    }

    let companyId =
      typeof body.companyId === "string" && body.companyId
        ? body.companyId
        : contact?.company_id || null;
    if (typeof body.newCompanyName === "string" && body.newCompanyName.trim()) {
      const { data: newCompany, error: companyCreateError } =
        await supabaseAdmin
          .from("companies")
          .insert({
            name: body.newCompanyName.trim(),
            created_by_user_id: currentUser.id,
            created_by: currentUser.email || "Unknown",
          })
          .select("id")
          .single();
      if (companyCreateError || !newCompany) {
        console.error(
          "Unable to create company for LMS lead",
          companyCreateError,
        );
        return NextResponse.json(
          { error: "Unable to create company" },
          { status: 500 },
        );
      }
      companyId = newCompany.id;
    }
    if (companyId) {
      const { data: company } = await supabaseAdmin
        .from("companies")
        .select("id")
        .eq("id", companyId)
        .maybeSingle();
      if (!company)
        return NextResponse.json(
          { error: "Company was not found" },
          { status: 422 },
        );
    }

    if (body.createNewContact === true) {
      if (
        typeof body.newContactFirstName !== "string" ||
        !body.newContactFirstName.trim()
      ) {
        return NextResponse.json(
          { error: "Contact first name is required" },
          { status: 422 },
        );
      }
      if (
        typeof body.newContactLastName !== "string" ||
        !body.newContactLastName.trim()
      ) {
        return NextResponse.json(
          { error: "Contact last name is required" },
          { status: 422 },
        );
      }
      if (!companyId) {
        return NextResponse.json(
          { error: "Select or create a company for the new contact" },
          { status: 422 },
        );
      }
      const { data: newContact, error: contactCreateError } =
        await supabaseAdmin
          .from("contacts")
          .insert({
            company_id: companyId,
            first_name: body.newContactFirstName.trim(),
            last_name: body.newContactLastName.trim(),
            email:
              typeof body.newContactEmail === "string" &&
              body.newContactEmail.trim()
                ? body.newContactEmail.trim()
                : null,
          })
          .select("id, company_id, email")
          .single();
      if (contactCreateError || !newContact) {
        console.error(
          "Unable to create contact for LMS lead",
          contactCreateError,
        );
        return NextResponse.json(
          { error: "Unable to create contact" },
          { status: 500 },
        );
      }
      contact = newContact;
    }

    let assignedUserName: string | null = null;
    if (typeof body.assignedUserId === "string" && body.assignedUserId) {
      const { data: assignee } = await supabaseAdmin
        .from("users")
        .select("id, full_name, email")
        .eq("id", body.assignedUserId)
        .maybeSingle();
      if (!assignee)
        return NextResponse.json(
          { error: "Deal owner was not found" },
          { status: 422 },
        );
      assignedUserName = assignee.full_name || assignee.email;
    }

    const closeDate =
      typeof body.closeDate === "string" && body.closeDate
        ? body.closeDate
        : null;
    if (
      closeDate &&
      Number.isNaN(new Date(`${closeDate}T00:00:00`).getTime())
    ) {
      return NextResponse.json(
        { error: "A valid close date is required" },
        { status: 422 },
      );
    }

    const { data: lead, error: leadError } = await supabaseAdmin
      .from("campaign_form_submissions")
      .insert({
        form_slug: "manual",
        source_url: "manual://lms",
        website: "",
        email: contact?.email || "",
        authenticated_user_id: currentUser.id,
        authenticated_user_email: currentUser.email || "Unknown",
        questionnaire: [],
        metadata: { created_manually: true },
        lead_name: body.leadName.trim(),
        contact_id: contact?.id || null,
        company_id: companyId,
        assigned_user_id:
          typeof body.assignedUserId === "string" && body.assignedUserId
            ? body.assignedUserId
            : null,
        assigned_at:
          typeof body.assignedUserId === "string" && body.assignedUserId
            ? new Date().toISOString()
            : null,
        pipeline: body.pipeline.trim(),
        lead_status: body.leadStatus,
        lead_status_updated_at: new Date().toISOString(),
        amount,
        close_date: closeDate,
      })
      .select("id")
      .single();

    if (leadError || !lead) {
      console.error("Unable to create LMS lead", leadError);
      return NextResponse.json(
        { error: "Unable to create lead" },
        { status: 500 },
      );
    }

    await notifyNewDeal(lead.id, currentUser.id);
    if (body.leadStatus === "won") await notifyDealWon(lead.id, currentUser.id);

    await supabaseAdmin.from("campaign_lead_status_history").insert({
      submission_id: lead.id,
      from_status: null,
      to_status: body.leadStatus,
      event_type: "status_changed",
      assigned_user_id:
        typeof body.assignedUserId === "string" && body.assignedUserId
          ? body.assignedUserId
          : null,
      assigned_user_name: assignedUserName,
      changed_by_id: currentUser.id,
      changed_by_email: currentUser.email ?? null,
    });

    if (body.createTask === true) {
      await supabaseAdmin.from("tasks").insert({
        patient_id: null,
        lead_submission_id: lead.id,
        name: `Follow up on ${body.leadName.trim()}`,
        status: "in_progress",
        priority: "medium",
        type: "todo",
        created_by_user_id: currentUser.id,
        created_by_name: currentUser.email || "Unknown",
        assigned_user_id:
          typeof body.assignedUserId === "string" && body.assignedUserId
            ? body.assignedUserId
            : null,
        assigned_user_name: assignedUserName,
        source: "operations",
      });
    }

    if (
      body.pipeline.trim().toLowerCase() === "mutant leads" &&
      contact?.email
    ) {
      try {
        await addContactToBrevoList(contact.email, 224);
      } catch (error) {
        console.error("Unable to sync LMS lead contact to Brevo list 224", error);
      }
    }

    return NextResponse.json({ leadId: lead.id }, { status: 201 });
  }

  if (
    typeof body.leadId !== "string" ||
    typeof body.name !== "string" ||
    !body.name.trim()
  ) {
    return NextResponse.json(
      { error: "A lead and task name are required" },
      { status: 422 },
    );
  }
  if (
    body.taskType !== undefined &&
    !TASK_TYPES.includes(body.taskType as (typeof TASK_TYPES)[number])
  ) {
    return NextResponse.json(
      { error: "A valid task type is required" },
      { status: 422 },
    );
  }
  if (
    body.priority !== undefined &&
    !TASK_PRIORITIES.includes(body.priority as (typeof TASK_PRIORITIES)[number])
  ) {
    return NextResponse.json(
      { error: "A valid task priority is required" },
      { status: 422 },
    );
  }
  if (
    body.status !== undefined &&
    !TASK_STATUSES.includes(body.status as (typeof TASK_STATUSES)[number])
  ) {
    return NextResponse.json(
      { error: "A valid task status is required" },
      { status: 422 },
    );
  }
  if (
    body.dueDate !== undefined &&
    body.dueDate !== "" &&
    typeof body.dueDate !== "string"
  ) {
    return NextResponse.json(
      { error: "A valid due date is required" },
      { status: 422 },
    );
  }
  if (
    body.assignedUserId !== undefined &&
    body.assignedUserId !== null &&
    typeof body.assignedUserId !== "string"
  ) {
    return NextResponse.json(
      { error: "A valid assigned user is required" },
      { status: 422 },
    );
  }

  const { data: lead } = await supabaseAdmin
    .from("campaign_form_submissions")
    .select("id")
    .eq("id", body.leadId)
    .maybeSingle();
  if (!lead)
    return NextResponse.json({ error: "Lead was not found" }, { status: 404 });

  let assignedUserName: string | null = null;
  if (typeof body.assignedUserId === "string") {
    const { data: assignee } = await supabaseAdmin
      .from("users")
      .select("id, full_name, email")
      .eq("id", body.assignedUserId)
      .maybeSingle();
    if (!assignee)
      return NextResponse.json(
        { error: "Assigned user was not found" },
        { status: 422 },
      );
    assignedUserName = assignee.full_name || assignee.email;
  }

  let activityDate: string | null = null;
  if (typeof body.dueDate === "string" && body.dueDate) {
    const dueTime =
      typeof body.dueTime === "string" && body.dueTime ? body.dueTime : "09:00";
    // The picked time is Dubai time; the server runs in UTC, so give the offset.
    const parsed = new Date(`${body.dueDate}T${dueTime}:00+04:00`);
    if (Number.isNaN(parsed.getTime()))
      return NextResponse.json(
        { error: "A valid due date is required" },
        { status: 422 },
      );
    activityDate = parsed.toISOString();
  }

  const { data: task, error } = await supabaseAdmin
    .from("tasks")
    .insert({
      patient_id: null,
      lead_submission_id: body.leadId,
      name: body.name.trim(),
      content:
        typeof body.notes === "string" && body.notes.trim()
          ? body.notes.trim()
          : null,
      status: body.status || "in_progress",
      priority: body.priority || "medium",
      type: body.taskType || "todo",
      activity_date: activityDate,
      reminder_enabled: body.reminder === true,
      created_by_user_id: currentUser.id,
      created_by_name: currentUser.email || "Unknown",
      assigned_user_id:
        typeof body.assignedUserId === "string" ? body.assignedUserId : null,
      assigned_user_name: assignedUserName,
      source: "operations",
    })
    .select(
      "id, lead_submission_id, name, content, status, priority, type, activity_date, reminder_enabled, created_at, created_by_name, assigned_user_id, assigned_user_name",
    )
    .single();

  if (error || !task) {
    console.error("Unable to create LMS task", error);
    return NextResponse.json(
      { error: "Unable to create task" },
      { status: 500 },
    );
  }

  const { error: historyError } = await supabaseAdmin
    .from("task_history")
    .insert({
      task_id: task.id,
      action_type: "created",
      new_value: task.name,
      changed_by_user_id: currentUser.id,
      changed_by_name: currentUser.email || "Unknown",
    });
  if (historyError)
    console.error("Unable to record LMS task history", historyError);

  return NextResponse.json({ task: { ...task, history: [] } }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const currentUser = await authenticate(request);
  if (!currentUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    id?: unknown;
    status?: unknown;
    assignedUserId?: unknown;
    amount?: unknown;
    companyId?: unknown;
    closeDate?: unknown;
    lostReason?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.id !== "string") {
    return NextResponse.json(
      { error: "A valid lead id is required" },
      { status: 422 },
    );
  }

  const update: Record<string, string | number | null> = {};
  let previousStatus: string | null = null;
  let previousAssignedUserId: string | null = null;
  let assignedUserName: string | null = null;
  if (body.status !== undefined || body.assignedUserId !== undefined) {
    const { data, error: existingLeadError } = await supabaseAdmin
      .from("campaign_form_submissions")
      .select("lead_status, assigned_user_id")
      .eq("id", body.id)
      .maybeSingle();
    if (existingLeadError || !data)
      return NextResponse.json(
        { error: "Lead was not found" },
        { status: 404 },
      );
    previousStatus = data.lead_status;
    previousAssignedUserId = data.assigned_user_id;
  }
  if (body.status !== undefined) {
    if (!LEAD_STATUSES.includes(body.status as LeadStatus)) {
      return NextResponse.json(
        { error: "A valid lead status is required" },
        { status: 422 },
      );
    }
    if (previousStatus !== body.status) {
      update.lead_status = body.status as string;
      update.lead_status_updated_at = new Date().toISOString();
      if (body.status !== "lost") update.lost_reason = null;
    }
  }
  if (body.lostReason !== undefined) {
    if (typeof body.lostReason !== "string" || !(LOST_REASONS as readonly string[]).includes(body.lostReason)) {
      return NextResponse.json({ error: "Choose why the deal was lost." }, { status: 422 });
    }
    update.lost_reason = body.lostReason;
  }
  if (update.lead_status === "lost" && update.lost_reason === undefined) {
    return NextResponse.json({ error: "Choose why the deal was lost." }, { status: 422 });
  }
  if (body.assignedUserId !== undefined) {
    if (
      body.assignedUserId !== null &&
      typeof body.assignedUserId !== "string"
    ) {
      return NextResponse.json(
        { error: "A valid assigned user is required" },
        { status: 422 },
      );
    }
    if (typeof body.assignedUserId === "string") {
      const { data: assignee } = await supabaseAdmin
        .from("users")
        .select("id, full_name, email")
        .eq("id", body.assignedUserId)
        .maybeSingle();
      if (!assignee)
        return NextResponse.json(
          { error: "Assigned user was not found" },
          { status: 422 },
        );
      assignedUserName = assignee.full_name || assignee.email;
    }
    update.assigned_user_id = body.assignedUserId as string | null;
    update.assigned_at = body.assignedUserId ? new Date().toISOString() : null;
  }
  if (body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json(
        { error: "Amount must be zero or greater" },
        { status: 422 },
      );
    }
    update.amount = amount;
  }
  if (body.companyId !== undefined) {
    if (body.companyId !== null && typeof body.companyId !== "string") {
      return NextResponse.json(
        { error: "A valid company is required" },
        { status: 422 },
      );
    }
    if (typeof body.companyId === "string") {
      const { data: company } = await supabaseAdmin
        .from("companies")
        .select("id")
        .eq("id", body.companyId)
        .maybeSingle();
      if (!company) {
        return NextResponse.json(
          { error: "Company was not found" },
          { status: 422 },
        );
      }
    }
    update.company_id = body.companyId as string | null;
  }
  if (body.closeDate !== undefined) {
    if (
      body.closeDate !== null &&
      body.closeDate !== "" &&
      typeof body.closeDate !== "string"
    ) {
      return NextResponse.json(
        { error: "A valid close date is required" },
        { status: 422 },
      );
    }
    const closeDate =
      typeof body.closeDate === "string" && body.closeDate
        ? body.closeDate
        : null;
    if (
      closeDate &&
      Number.isNaN(new Date(`${closeDate}T00:00:00`).getTime())
    ) {
      return NextResponse.json(
        { error: "A valid close date is required" },
        { status: 422 },
      );
    }
    update.close_date = closeDate;
  }
  if (Object.keys(update).length === 0) {
    return NextResponse.json({
      lead: { id: body.id, lead_status: previousStatus },
    });
  }

  const { data, error } = await supabaseAdmin
    .from("campaign_form_submissions")
    .update(update)
    .eq("id", body.id)
    .select(
      "id, lead_status, lead_status_updated_at, assigned_user_id, assigned_at, amount, company_id, close_date, pipeline, lost_reason",
    )
    .single();

  if (error) {
    console.error("Unable to update LMS lead", error);
    return NextResponse.json(
      { error: "Unable to update lead" },
      { status: 500 },
    );
  }

  let history = null;
  if (body.status !== undefined && previousStatus !== body.status) {
    const { data: historyData, error: historyError } = await supabaseAdmin
      .from("campaign_lead_status_history")
      .insert({
        submission_id: body.id,
        from_status: previousStatus,
        to_status: body.status,
        changed_by_id: currentUser.id,
        changed_by_email: currentUser.email ?? null,
        event_type: "status_changed",
      })
      .select(
        "id, submission_id, from_status, to_status, event_type, assigned_user_id, assigned_user_name, changed_by_email, changed_at",
      )
      .single();
    if (historyError)
      console.error("Unable to record LMS status history", historyError);
    history = historyData;
  }
  const assignmentChanged =
    body.assignedUserId !== undefined &&
    previousAssignedUserId !== (body.assignedUserId as string | null);
  if (assignmentChanged) {
    const currentStatus =
      (body.status as string | undefined) || previousStatus || "discovery";
    const { data: assignmentHistory, error: assignmentHistoryError } =
      await supabaseAdmin
        .from("campaign_lead_status_history")
        .insert({
          submission_id: body.id,
          from_status: currentStatus,
          to_status: currentStatus,
          event_type: "assignment_changed",
          assigned_user_id: body.assignedUserId as string | null,
          assigned_user_name: assignedUserName,
          changed_by_id: currentUser.id,
          changed_by_email: currentUser.email ?? null,
        })
        .select(
          "id, submission_id, from_status, to_status, event_type, assigned_user_id, assigned_user_name, changed_by_email, changed_at",
        )
        .single();
    if (assignmentHistoryError)
      console.error(
        "Unable to record LMS assignment history",
        assignmentHistoryError,
      );
    if (assignmentHistory) history = assignmentHistory;
  }
  // Stage changes (and a changed lost reason) on Mutant Leads deals go to Meta through Make.
  if (update.lead_status !== undefined || update.lost_reason !== undefined) {
    await sendDealStageToMeta(body.id);
  }
  if (update.lead_status === "won") await notifyDealWon(body.id, currentUser.id);
  return NextResponse.json({ lead: data, history });
}
