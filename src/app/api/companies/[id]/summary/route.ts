import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

type Summary = { headline: string; points: string[] };

/** Writes a short account summary for a company (like Brevo's company summary) and stores it on the company. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !auth.user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Claude is not set up on the server yet. Add ANTHROPIC_API_KEY to Cream's environment." }, { status: 503 });

  const { id } = await params;
  const { data: company } = await supabaseAdmin
    .from("companies")
    .select("id, name, legal_name, website, industry, size, town, country, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!company) return NextResponse.json({ error: "Company not found." }, { status: 404 });

  const { data: projects } = await supabaseAdmin
    .from("projects")
    .select("id, name, status, project_types, value, start_date, due_date, created_at, is_archived")
    .eq("company_id", id)
    .order("created_at", { ascending: false })
    .limit(30);
  const projectIds = (projects ?? []).map((project) => project.id as string);

  const [contactsRes, notesRes, tasksRes, invoicesRes] = await Promise.all([
    supabaseAdmin.from("contacts").select("first_name, last_name, job_title, is_primary, created_at").eq("company_id", id).limit(20),
    supabaseAdmin.from("company_notes").select("body, is_pinned, author_name, created_at").eq("company_id", id).order("created_at", { ascending: false }).limit(15),
    supabaseAdmin
      .from("tasks")
      .select("name, status, activity_date, assigned_user_name, completed_at")
      .or(projectIds.length ? `company_id.eq.${id},project_id.in.(${projectIds.join(",")})` : `company_id.eq.${id}`)
      .order("activity_date", { ascending: false })
      .limit(30),
    projectIds.length
      ? supabaseAdmin.from("invoices").select("invoice_type, status, total, currency, issue_date, paid_date").in("project_id", projectIds).limit(40)
      : Promise.resolve({ data: [] }),
  ]);

  const record = {
    today: new Date().toISOString().slice(0, 10),
    company,
    contacts: contactsRes.data ?? [],
    projects: projects ?? [],
    notes: (notesRes.data ?? []).map((note) => ({ ...note, body: String(note.body).slice(0, 800) })),
    tasks: tasksRes.data ?? [],
    invoices: invoicesRes.data ?? [],
  };

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 600,
      system:
        "You summarise a client company's record in a CRM for an agency account team. Use only facts in the record; never guess. Write in British English, plain and specific, with no em dashes. Reply with JSON only: {\"headline\": string (under 12 words, the account's current state), \"points\": string[] (3 or 4 short sentences: what we do for them, where the work stands, money owed or paid, what needs attention next)}.",
      messages: [{ role: "user", content: JSON.stringify(record) }],
    });
    const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    const parsed = JSON.parse(json) as Summary;
    const summary: Summary = {
      headline: String(parsed.headline ?? "").replace(/\u2014/g, ","),
      points: (Array.isArray(parsed.points) ? parsed.points : []).map((point) => String(point).replace(/\u2014/g, ",")).slice(0, 5),
    };
    const at = new Date().toISOString();
    await supabaseAdmin.from("companies").update({ ai_summary: summary, ai_summary_at: at }).eq("id", id);
    return NextResponse.json({ summary, at });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not write the summary." }, { status: 502 });
  }
}
