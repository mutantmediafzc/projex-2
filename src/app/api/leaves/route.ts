import { NextRequest, NextResponse } from "next/server";
import { leaveYearOf, yearBalance } from "@/lib/leaveYearBalances";
import { createClient } from "@supabase/supabase-js";
import { canFilePastLeave, getLeaveToday } from "@/lib/leaveDateAccess";
import { countWorkingDays } from "@/lib/leaveDays";
import { isLeaveAdmin } from "@/lib/leaveAdminAccess";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

// Helper: Verify user session from Authorization header
async function verifySession(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "") || request.cookies.get("sb-access-token")?.value;
  
  if (!token) {
    // Fallback: get session from Supabase client cookie
    const cookieHeader = request.headers.get("cookie") || "";
    const match = cookieHeader.match(/sb-[^-]+-auth-token=([^;]+)/);
    if (match) {
      try {
        const parsed = JSON.parse(decodeURIComponent(match[1]));
        if (parsed?.[0]?.access_token) {
          const { data } = await supabaseAdmin.auth.getUser(parsed[0].access_token);
          return data.user;
        }
      } catch {}
    }
    return null;
  }
  
  const { data } = await supabaseAdmin.auth.getUser(token);
  return data.user;
}

async function isHR(userId: string) {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  return isLeaveAdmin(supabaseAdmin, data.user);
}

/** Active team members whose line manager is this person. */
async function directReportIds(managerId: string) {
  const { data } = await supabaseAdmin.from("users").select("id").eq("line_manager_id", managerId).eq("is_active", true);
  return (data ?? []).map((row) => row.id as string);
}

/** Who approves this person's leave: their line manager, or the Admins and Super Admins when they have none. */
async function leaveApproversFor(userId: string) {
  const { data: person } = await supabaseAdmin.from("users").select("line_manager_id").eq("id", userId).maybeSingle();
  if (person?.line_manager_id) {
    const { data: manager } = await supabaseAdmin
      .from("users")
      .select("id, full_name")
      .eq("id", person.line_manager_id)
      .eq("is_active", true)
      .maybeSingle();
    if (manager) return { data: [manager], error: null };
  }
  return supabaseAdmin.from("users").select("id, full_name").in("role", ["admin", "super_admin", "owner"]).eq("is_active", true);
}

async function createLeaveNotifications(
  recipients: Array<{ id: string; full_name?: string | null }>,
  notification: { name: string; content: string; createdById?: string; createdByName?: string | null },
) {
  if (recipients.length === 0) return;

  const { error } = await supabaseAdmin.from("tasks").insert(
    recipients.map((recipient) => ({
      name: notification.name,
      content: notification.content,
      status: "not_started",
      priority: "medium",
      type: "other",
      activity_date: new Date().toISOString(),
      assigned_user_id: recipient.id,
      assigned_user_name: recipient.full_name ?? null,
      created_by_user_id: notification.createdById ?? null,
      created_by_name: notification.createdByName ?? "Leave Management",
      source: "leave",
    })),
  );

  // A notification failure must not roll back an otherwise valid leave action.
  if (error) console.error("Failed to create leave notifications:", error.message);
}

// GET - Fetch leave requests
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const status = searchParams.get("status");
    const all = searchParams.get("all") === "true";

    // Admins and Super Admins see every request; a line manager sees their direct reports' requests.
    let reportIds: string[] | null = null;
    if (all) {
      const currentUser = await verifySession(request);
      if (!currentUser) {
        return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
      }
      if (!(await isHR(currentUser.id))) {
        reportIds = await directReportIds(currentUser.id);
        if (reportIds.length === 0) {
          return NextResponse.json({ error: "Leave approval access required." }, { status: 403 });
        }
      }
    }

    let query = supabaseAdmin.from("leaves").select(`
      *,
      user:users!leaves_user_id_fkey(id, full_name, email, avatar_url),
      reviewer:users!leaves_reviewed_by_fkey(id, full_name)
    `);

    if (!all && userId) {
      query = query.eq("user_id", userId);
    }
    if (all && reportIds) {
      query = query.in("user_id", reportIds);
    }

    if (status) {
      query = query.eq("status", status);
    }

    query = query.order("created_at", { ascending: false });

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ leaves: data });
  } catch {
    return NextResponse.json({ error: "Failed to fetch leaves" }, { status: 500 });
  }
}

// POST - Create leave request
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, leaveType, startDate, endDate, reason } = body;

    if (!userId || !leaveType || !startDate || !endDate) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    if (!["annual", "sick", "unpaid", "maternity", "lieu"].includes(leaveType)) {
      return NextResponse.json({ error: "Invalid leave type" }, { status: 400 });
    }

    const currentUser = await verifySession(request);
    if (!currentUser) {
      return NextResponse.json({ error: "You must be signed in." }, { status: 401 });
    }
    if (currentUser.id !== userId && !(await isHR(currentUser.id))) {
      return NextResponse.json(
        { error: "Leave approval permission is required to file for another employee." },
        { status: 403 },
      );
    }

    // Calculate days count
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
        !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
        start.toISOString().slice(0, 10) !== startDate || end.toISOString().slice(0, 10) !== endDate) {
      return NextResponse.json({ error: "Invalid leave dates" }, { status: 400 });
    }
    if (end < start) {
      return NextResponse.json({ error: "End date must be after start date" }, { status: 400 });
    }
    if (!canFilePastLeave(currentUser.email) && startDate < getLeaveToday()) {
      return NextResponse.json({ error: "Start date cannot be in the past" }, { status: 403 });
    }
    // Saturdays, Sundays and public holidays don't count towards leave.
    const { data: holidays } = await supabaseAdmin
      .from("public_holidays")
      .select("holiday_date")
      .gte("holiday_date", startDate)
      .lte("holiday_date", endDate);
    const daysCount = countWorkingDays(startDate, endDate, (holidays ?? []).map((holiday) => holiday.holiday_date as string));
    if (daysCount === 0) {
      return NextResponse.json({ error: "Those dates are all weekends or public holidays, so no leave is needed." }, { status: 400 });
    }

    // Validate against available balance
    const { data: userData, error: userError } = await supabaseAdmin
      .from("users")
      .select("annual_leave_total, sick_leave_total, maternity_leave_eligible")
      .eq("id", userId)
      .single();
    // Leave counts against the balance of the year it starts in.
    const yb = await yearBalance(supabaseAdmin, userId, leaveYearOf(startDate));

    if (userError) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const [{ data: excalibur }, { data: policy }] = await Promise.all([
      supabaseAdmin.from("excalibur_leave_members").select("user_id").eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("leave_policy_settings").select("*").eq("id", "default").maybeSingle(),
    ]);

    const baseAnnualLeaveTotal = policy
      ? (excalibur ? policy.excalibur_annual_total : policy.standard_annual_total)
      : (userData.annual_leave_total ?? 30);
    // Lieu days have their own balance (lieu leave type), separate from annual leave.
    const annualLeaveTotal = baseAnnualLeaveTotal + yb.carry_over;
    const annualLeaveUsed = yb.annual_used;
    const sickLeaveTotal = policy
      ? (excalibur ? policy.excalibur_sick_total : policy.standard_sick_total)
      : (userData.sick_leave_total ?? 90);

    if (leaveType === "annual") {
      const available = annualLeaveTotal - annualLeaveUsed;
      if (daysCount > available) {
        return NextResponse.json(
          { error: `Insufficient annual leave balance. Available: ${available} days` },
          { status: 400 }
        );
      }
    } else if (leaveType === "sick") {
      const available = sickLeaveTotal - yb.sick_used;
      if (daysCount > available) {
        return NextResponse.json(
          { error: `Insufficient sick leave balance. Available: ${available} days` },
          { status: 400 }
        );
      }
    } else if (leaveType === "lieu") {
      const available = yb.lieu_total - yb.lieu_used;
      if (daysCount > available) {
        return NextResponse.json(
          { error: `Insufficient lieu leave balance. Available: ${available} days` },
          { status: 400 }
        );
      }
    } else if (leaveType === "maternity") {
      if (!userData.maternity_leave_eligible) {
        return NextResponse.json(
          { error: "You are not eligible for maternity leave." },
          { status: 403 }
        );
      }
      const available = 90 - yb.maternity_used;
      if (daysCount > available) {
        return NextResponse.json(
          { error: `Insufficient maternity leave balance. Available: ${available} days` },
          { status: 400 }
        );
      }
    }

    // Create leave request
    const { data, error } = await supabaseAdmin
      .from("leaves")
      .insert({
        user_id: userId,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        days_count: daysCount,
        reason: reason || null,
        status: "pending",
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Who: Settings > Notification settings > New leave request (the line manager by default, or Admins when there is none).
    const setting = await getNotificationSetting("leave.request");
    const [{ data: applicant }, { data: approvers, error: approversError }] = await Promise.all([
      supabaseAdmin.from("users").select("id, full_name").eq("id", userId).single(),
      setting.audiences.includes("leave_approvers")
        ? leaveApproversFor(userId)
        : Promise.resolve({ data: [] as { id: string; full_name: string | null }[], error: null }),
    ]);
    const extra = await onlyActive(setting.user_ids);
    const { data: extraPeople } = extra.length ? await supabaseAdmin.from("users").select("id, full_name").in("id", extra) : { data: [] };
    const recipients = [...(approvers ?? []), ...(extraPeople ?? [])].filter((person, index, list) => list.findIndex((other) => other.id === person.id) === index);

    if (approversError) {
      console.error("Failed to load leave approvers for notification:", approversError.message);
    } else if (setting.enabled) {
      await createLeaveNotifications(recipients, {
        name: `New ${leaveType} leave request`,
        content: `${applicant?.full_name ?? "An employee"} requested ${daysCount} day${daysCount === 1 ? "" : "s"} of ${leaveType} leave (${startDate} to ${endDate}).`,
        createdById: userId,
        createdByName: applicant?.full_name,
      });
    }

    return NextResponse.json({ leave: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create leave request" }, { status: 500 });
  }
}

// PATCH - Update leave status (approve/reject) - line manager, Admin or Super Admin
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { leaveId, status, reviewedBy, reviewNotes } = body;

    if (!leaveId || !status || !reviewedBy) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    if (!["approved", "rejected"].includes(status)) {
      return NextResponse.json(
        { error: "Invalid status. Must be 'approved' or 'rejected'" },
        { status: 400 }
      );
    }

    if (status === "rejected" && (!reviewNotes || !String(reviewNotes).trim())) {
      return NextResponse.json(
        { error: "A reason is required when denying a leave request." },
        { status: 400 }
      );
    }

    // Get leave details first
    const { data: leaveData, error: leaveError } = await supabaseAdmin
      .from("leaves")
      .select("*")
      .eq("id", leaveId)
      .single();

    if (leaveError || !leaveData) {
      return NextResponse.json({ error: "Leave request not found" }, { status: 404 });
    }

    // Security: the reviewer must be the signed-in person, and either the requester's line manager or an Admin / Super Admin.
    const currentUser = await verifySession(request);
    let canReview = !!currentUser && currentUser.id === reviewedBy;
    if (canReview && currentUser) {
      const { data: requester } = await supabaseAdmin.from("users").select("line_manager_id").eq("id", leaveData.user_id).maybeSingle();
      canReview = requester?.line_manager_id === currentUser.id || await isHR(currentUser.id);
    }
    if (!canReview) {
      return NextResponse.json(
        { error: "Only the line manager, an Admin or a Super Admin can approve or reject this leave request." },
        { status: 403 }
      );
    }

    if (leaveData.status !== "pending") {
      return NextResponse.json(
        { error: "Only pending leave requests can be updated" },
        { status: 400 }
      );
    }

    // Update leave status
    const { data, error } = await supabaseAdmin
      .from("leaves")
      .update({
        status,
        reviewed_by: reviewedBy,
        reviewed_at: new Date().toISOString(),
        review_notes: reviewNotes ? String(reviewNotes).trim() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", leaveId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const [{ data: applicant }, { data: reviewer }] = await Promise.all([
      supabaseAdmin.from("users").select("id, full_name").eq("id", leaveData.user_id).single(),
      supabaseAdmin.from("users").select("id, full_name").eq("id", reviewedBy).single(),
    ]);

    // Who: Settings > Notification settings > Leave approved or rejected (the person who asked by default).
    const decisionSetting = await getNotificationSetting("leave.decision");
    const decisionExtra = await onlyActive(decisionSetting.user_ids);
    const { data: decisionPeople } = decisionExtra.length ? await supabaseAdmin.from("users").select("id, full_name").in("id", decisionExtra) : { data: [] };
    if (decisionSetting.enabled) {
      const decisionDetails = `${leaveData.leave_type} leave request for ${leaveData.start_date} to ${leaveData.end_date} was ${status}.${status === "rejected" && reviewNotes ? ` Reason: ${String(reviewNotes).trim()}` : ""}`;
      if (decisionSetting.audiences.includes("requester")) {
        await createLeaveNotifications([{ id: leaveData.user_id, full_name: applicant?.full_name }], {
          name: `Leave request ${status}`,
          content: `Your ${decisionDetails}`,
          createdById: reviewedBy,
          createdByName: reviewer?.full_name,
        });
      }
      const others = (decisionPeople ?? []).filter((person) => person.id !== leaveData.user_id);
      if (others.length) {
        await createLeaveNotifications(others, {
          name: `Leave request ${status}`,
          content: `${applicant?.full_name ?? "An employee"}'s ${decisionDetails}`,
          createdById: reviewedBy,
          createdByName: reviewer?.full_name,
        });
      }
    }

    return NextResponse.json({ leave: data });
  } catch {
    return NextResponse.json({ error: "Failed to update leave request" }, { status: 500 });
  }
}

// DELETE - Remove a leave request - HR ONLY
export async function DELETE(request: NextRequest) {
  try {
    const currentUser = await verifySession(request);
    if (!currentUser || !(await isHR(currentUser.id))) {
      return NextResponse.json(
        { error: "Unauthorized. Only HR can delete leave requests." },
        { status: 403 },
      );
    }

    const leaveId = new URL(request.url).searchParams.get("leaveId");
    if (!leaveId) {
      return NextResponse.json({ error: "Leave request ID is required." }, { status: 400 });
    }

    const { data: leaveData, error: leaveError } = await supabaseAdmin
      .from("leaves")
      .select("id, status, leave_type, days_count")
      .eq("id", leaveId)
      .maybeSingle();

    if (leaveError) {
      return NextResponse.json({ error: leaveError.message }, { status: 500 });
    }
    if (!leaveData) {
      return NextResponse.json({ error: "Leave request not found." }, { status: 404 });
    }

    // The leave balance trigger restores used days when an approved request is deleted.
    const { error: deleteError } = await supabaseAdmin
      .from("leaves")
      .delete()
      .eq("id", leaveId);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    return NextResponse.json({
      deletedLeave: leaveData,
      balanceRestored: leaveData.status === "approved"
        && ["annual", "sick", "maternity", "lieu"].includes(leaveData.leave_type),
    });
  } catch {
    return NextResponse.json({ error: "Failed to delete leave request" }, { status: 500 });
  }
}
