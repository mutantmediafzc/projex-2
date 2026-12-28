import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole, roleChangeError } from "@/lib/userRoleAccess";

/** Signed-in Admin or Super Admin, or a ready-made error response. */
async function requireAdmin(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return { error: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  if (caller.role === "staff") return { error: NextResponse.json({ error: "Only Admins can change team members." }, { status: 403 }) };
  return { caller };
}

interface RouteContext {
  params: Promise<{ id: string }>;
}

// GET user by ID
export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { id } = await context.params;
    if (!(await callerWithRole(request))) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

    const { data: { user }, error } = await supabaseAdmin.auth.admin.getUserById(id);
    
    if (error || !user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    
    // Get additional data from users table
    const { data: dbUser } = await supabaseAdmin
      .from("users")
      .select("is_active, work_status, avatar_url, job_title")
      .eq("id", id)
      .single();

    return NextResponse.json({
      id: user.id,
      email: user.email,
      firstName: meta.first_name || "",
      lastName: meta.last_name || "",
      role: meta.role || "staff",
      designation: (dbUser?.job_title as string | null) || "",
      avatar_url: dbUser?.avatar_url || meta.avatar_url || null,
      is_active: dbUser?.is_active ?? true,
      work_status: dbUser?.work_status || "available",
    });
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch user" }, { status: 500 });
  }
}

// PATCH update user
export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { id } = await context.params;
    const gate = await requireAdmin(request);
    if (gate.error) return gate.error;
    const body = await request.json();
    const { firstName, lastName, role, designation, jobTitle, is_active, avatar_url, lineManagerId, office } = body;

    // Sign-in email: Admins only; only a Super Admin can change a Super Admin's email.
    let newEmail: string | null = null;
    if (body.email !== undefined) {
      const email = String(body.email || "").trim().toLowerCase();
      const { data: targetAuth } = await supabaseAdmin.auth.admin.getUserById(id);
      if (!targetAuth.user) return NextResponse.json({ error: "User not found" }, { status: 404 });
      if (email !== (targetAuth.user.email ?? "").toLowerCase()) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
        const caller = await callerWithRole(request);
        if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
        if (caller.role === "staff") return NextResponse.json({ error: "Only Admins can change a sign-in email." }, { status: 403 });
        const { data: target } = await supabaseAdmin.from("users").select("role").eq("id", id).maybeSingle();
        const targetIsSuper = target?.role === "super_admin" || targetAuth.user.user_metadata?.role === "super_admin";
        if (targetIsSuper && caller.role !== "super_admin") return NextResponse.json({ error: "Only a Super Admin can change a Super Admin's email." }, { status: 403 });
        newEmail = email;
      }
    }

    // Role changes: Admins can set Staff or Admin; only Super Admins can set or change a Super Admin.
    if (role !== undefined) {
      const { data: target } = await supabaseAdmin.from("users").select("role").eq("id", id).maybeSingle();
      const { data: targetAuth } = await supabaseAdmin.auth.admin.getUserById(id);
      const currentRole = (target?.role as string | null) === "super_admin" || targetAuth.user?.user_metadata?.role === "super_admin" ? "super_admin" : (target?.role as string | null);
      if (role !== currentRole) {
        const caller = await callerWithRole(request);
        if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
        const problem = roleChangeError(caller.role, String(role), currentRole);
        if (problem) return NextResponse.json({ error: problem }, { status: 403 });
      }
    }

    if (lineManagerId !== undefined && lineManagerId !== null && (typeof lineManagerId !== "string" || lineManagerId === id)) {
      return NextResponse.json({ error: "Someone cannot be their own line manager." }, { status: 400 });
    }

    if (newEmail) {
      // Confirmed straight away: the Admin is vouching for it, so no confirmation email is needed.
      const { error: emailError } = await supabaseAdmin.auth.admin.updateUserById(id, { email: newEmail, email_confirm: true });
      if (emailError) {
        const taken = /already|registered|exists/i.test(emailError.message);
        return NextResponse.json({ error: taken ? "Another account already uses that email." : emailError.message }, { status: 400 });
      }
    }

    // Update auth user metadata
    const updateData: Record<string, unknown> = {};
    if (firstName !== undefined) updateData.first_name = firstName;
    if (lastName !== undefined) updateData.last_name = lastName;
    if (role !== undefined) updateData.role = role;
    if (designation !== undefined) updateData.designation = designation;

    if (Object.keys(updateData).length > 0) {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, {
        user_metadata: updateData,
      });

      if (authError) {
        return NextResponse.json({ error: authError.message }, { status: 400 });
      }
    }

    // Update users table
    const dbUpdate: Record<string, unknown> = {};
    if (role !== undefined) dbUpdate.role = role;
    if (newEmail) dbUpdate.email = newEmail;
    if (designation !== undefined) dbUpdate.designation = designation;
    // Job title (Directory, documents' signatory title) follows the edit form's Job title.
    if (jobTitle !== undefined) dbUpdate.job_title = jobTitle || null;
    if (is_active !== undefined) dbUpdate.is_active = is_active;
    if (avatar_url !== undefined) dbUpdate.avatar_url = avatar_url;
    // Line manager: approves this person's leave first.
    if (lineManagerId !== undefined) dbUpdate.line_manager_id = lineManagerId || null;
    // Office: Dubai Office or Remote (Revenue Tracker groups team costs by it).
    if (office === "dubai" || office === "remote") dbUpdate.office = office;
    if (firstName !== undefined || lastName !== undefined) {
      const fullName = [firstName, lastName].filter(Boolean).join(" ");
      dbUpdate.full_name = fullName || null;
    }

    if (Object.keys(dbUpdate).length > 0) {
      const { data: updatedRows, error: dbError } = await supabaseAdmin
        .from("users")
        .update(dbUpdate)
        .eq("id", id)
        .select("id");

      if (dbError) {
        return NextResponse.json({ error: dbError.message }, { status: 500 });
      }

      // Some sign-ins have no Cream user record yet, so the update matched nothing. Create it.
      if (!updatedRows || updatedRows.length === 0) {
        const { data: authData } = await supabaseAdmin.auth.admin.getUserById(id);
        if (!authData?.user) {
          return NextResponse.json({ error: "User not found" }, { status: 404 });
        }
        const meta = (authData.user.user_metadata || {}) as Record<string, unknown>;
        const { error: insertError } = await supabaseAdmin.from("users").insert({
          id,
          email: authData.user.email ?? null,
          role: (meta.role as string) || "staff",
          ...dbUpdate,
        });
        if (insertError) {
          return NextResponse.json({ error: insertError.message }, { status: 500 });
        }
      }
    }

    // Revalidate the users page to reflect changes
    revalidatePath("/users");

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

// DELETE user (deactivate, not actually delete)
export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { id } = await context.params;
    const gate = await requireAdmin(request);
    if (gate.error) return gate.error;

    // Soft delete - just deactivate the user
    const { error } = await supabaseAdmin
      .from("users")
      .update({ is_active: false })
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Revalidate the users page to reflect changes
    revalidatePath("/users");

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Failed to deactivate user" }, { status: 500 });
  }
}
