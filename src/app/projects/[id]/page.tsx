import { supabaseClient } from "@/lib/supabaseClient";
import CollapseSidebarOnMount from "@/components/CollapseSidebarOnMount";
import ProjectNotesTasksCard from "./ProjectNotesTasksCard";
import ProjectWorkspace, { type WorkspaceView } from "./ProjectWorkspace";
import ProjectWorkflowsWrapper from "./ProjectWorkflowsWrapper";
import ProjectDanoteButton from "./ProjectDanoteButton";
import PerformanceMarketingButton from "./PerformanceMarketingButton";
import AdminTabsClient from "./AdminTabsClient";

interface ProjectPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

type AdminTab = "cockpit" | "invoice" | "workflows";

type ProjectRow = {
  id: string;
  company_id: string;
  primary_contact_id: string | null;
  name: string;
  description: string | null;
  status: string | null;
  processed_outcome: string | null;
  pipeline: string | null;
  project_type: string | null;
  social_calendar_id: string | null;
  value: number | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string | null;
  is_archived: boolean;
};

type CompanySummary = {
  id: string;
  name: string | null;
  logo_url: string | null;
  social_instagram: string | null;
  social_facebook: string | null;
  social_twitter: string | null;
  social_linkedin: string | null;
  social_tiktok: string | null;
};

type ContactSummary = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
};




async function getProjectWithRelations(id: string): Promise<{
  project: ProjectRow | null;
  company: CompanySummary | null;
  primaryContact: ContactSummary | null;
}> {
  try {
    const { data: project, error } = await supabaseClient
      .from("projects")
      .select(
        "id, company_id, primary_contact_id, name, description, status, processed_outcome, pipeline, project_type, social_calendar_id, value, start_date, due_date, created_at, is_archived",
      )
      .eq("id", id)
      .single();

    if (error || !project) {
      return { project: null, company: null, primaryContact: null };
    }

    const projectAny = project as any;

    let company: CompanySummary | null = null;
    const companyId = projectAny.company_id as string | null | undefined;
    if (companyId) {
      const { data: companyData } = await supabaseClient
        .from("companies")
        .select("id, name, logo_url, social_instagram, social_facebook, social_twitter, social_linkedin, social_tiktok")
        .eq("id", companyId)
        .maybeSingle();

      if (companyData) {
        company = companyData as CompanySummary;
      }
    }

    let primaryContact: ContactSummary | null = null;
    const primaryContactId = projectAny.primary_contact_id as string | null | undefined;
    
    // First try to get primary contact from project
    if (primaryContactId) {
      const { data: contactData } = await supabaseClient
        .from("contacts")
        .select("id, first_name, last_name, email, phone, job_title")
        .eq("id", primaryContactId)
        .maybeSingle();

      if (contactData) {
        primaryContact = contactData as ContactSummary;
      }
    }
    
    // If no primary contact on project, try to get from company's contacts
    if (!primaryContact && companyId) {
      const { data: companyContacts } = await supabaseClient
        .from("contacts")
        .select("id, first_name, last_name, email, phone, job_title")
        .eq("company_id", companyId)
        .order("created_at", { ascending: true })
        .limit(1);

      if (companyContacts && companyContacts.length > 0) {
        primaryContact = companyContacts[0] as ContactSummary;
      }
    }

    return {
      project: project as ProjectRow,
      company,
      primaryContact,
    };
  } catch {
    return { project: null, company: null, primaryContact: null };
  }
}

export default async function ProjectPage({
  params,
  searchParams,
}: ProjectPageProps) {
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;

  const { project, company, primaryContact } = await getProjectWithRelations(id);

  if (!project) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 text-sm text-red-700 shadow-sm">
        Project not found.
      </div>
    );
  }

  const param = (key: string) => {
    const value = resolvedSearchParams?.[key];
    if (typeof value === "string") return value;
    if (Array.isArray(value) && value.length > 0) return value[0];
    return undefined;
  };

  const rawAdminTab = param("tab");
  const adminTab: AdminTab =
    rawAdminTab === "cockpit" || rawAdminTab === "invoice" || rawAdminTab === "workflows" ? (rawAdminTab as AdminTab) : "cockpit";

  const requestedView = param("view");
  const initialView: WorkspaceView =
    param("mode") === "admin"
      ? "admin"
      : requestedView === "tasks" || requestedView === "workflow" || requestedView === "history"
        ? requestedView
        : "overview";

  return (
    <>
      <CollapseSidebarOnMount />
      <ProjectWorkspace
        key={project.id}
        project={project}
        company={company}
        contact={primaryContact}
        initialView={initialView}
        headerActions={
          <>
            <ProjectDanoteButton projectId={project.id} projectName={project.name} />
            <PerformanceMarketingButton projectId={project.id} />
          </>
        }
        tasksTab={<ProjectNotesTasksCard projectId={project.id} />}
        workflowTab={<ProjectWorkflowsWrapper projectId={project.id} projectType={project.project_type} />}
        adminTab={
          <div className="rounded-2xl border border-slate-200 bg-white">
            <AdminTabsClient projectId={project.id} projectName={project.name} projectType={project.project_type} activeTab={adminTab} />
          </div>
        }
      />
    </>
  );
}
