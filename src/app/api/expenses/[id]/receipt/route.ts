import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { EXPENSE_SELECT, expenseCaller } from "@/lib/expensesServer";

const BUCKET = "expense-receipts";
const MAX_BYTES = 10 * 1024 * 1024;

async function load(request: NextRequest, id: string) {
  const caller = await expenseCaller(request);
  if (!caller) return { error: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  const { data: expense } = await supabaseAdmin.from("financial_expenses").select("id, requested_by, receipt_path, receipt_name").eq("id", id).maybeSingle();
  if (!expense) return { error: NextResponse.json({ error: "Expense not found." }, { status: 404 }) };
  if (!caller.isManager && expense.requested_by !== caller.id) return { error: NextResponse.json({ error: "You don't have access to this receipt." }, { status: 403 }) };
  return { caller, expense };
}

/** GET: a short-lived link to the receipt file. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = await load(request, id);
  if ("error" in result) return result.error;
  if (!result.expense.receipt_path) return NextResponse.json({ error: "No receipt uploaded." }, { status: 404 });
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(result.expense.receipt_path, 120);
  if (error || !data?.signedUrl) return NextResponse.json({ error: error?.message || "Couldn't open the receipt." }, { status: 500 });
  return NextResponse.json({ url: data.signedUrl, name: result.expense.receipt_name });
}

/** POST (multipart, "file"): upload or replace the receipt, a PDF or an image up to 10 MB. People who manage expenses only. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = await load(request, id);
  if ("error" in result) return result.error;
  if (!result.caller.isManager) return NextResponse.json({ error: "Only people who manage expenses can add receipts." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose a file." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file is over 10 MB." }, { status: 400 });
  if (!(file.type === "application/pdf" || file.type.startsWith("image/"))) return NextResponse.json({ error: "Upload a PDF or an image." }, { status: 400 });

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-120) || "receipt";
  const path = `${id}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await supabaseAdmin.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type });
  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });

  const { data, error } = await supabaseAdmin
    .from("financial_expenses")
    .update({ receipt_path: path, receipt_name: file.name.slice(0, 200), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(EXPENSE_SELECT)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (result.expense.receipt_path) await supabaseAdmin.storage.from(BUCKET).remove([result.expense.receipt_path]);
  return NextResponse.json({ expense: data });
}
