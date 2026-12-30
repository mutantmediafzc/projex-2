"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { PROJECT_TYPES, projectTypeList } from "@/lib/projectTypes";
import ProjectTeam from "@/components/team/ProjectTeam";

type Project = {
  id: string;
  name: string;
  types: string[];
  social_calendar_id: string | null;
  seo_client_id: string | null;
  email_client_id: string | null;
  company: { id: string; name: string; logo_url: string | null } | null;
};

/** One project's team, from Production > Team Management. */
export default function ProjectTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("projects")
      .select("id, name, project_type, project_types, social_calendar_id, seo_client_id, email_client_id, company:companies(id, name, logo_url)")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        if (data) {
          const row = data as Record<string, unknown>;
          setProject({
            id: row.id as string,
            name: row.name as string,
            types: projectTypeList(row as { project_types?: string[] | null; project_type?: string | null }),
            social_calendar_id: (row.social_calendar_id as string | null) ?? null,
            seo_client_id: (row.seo_client_id as string | null) ?? null,
            email_client_id: (row.email_client_id as string | null) ?? null,
            company: ((Array.isArray(row.company) ? row.company[0] : row.company) as Project["company"]) ?? null,
          });
        }
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  if (loading) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  if (!project) {
    return (
      <div className="space-y-3">
        <Link href="/team-management" className="text-sm font-semibold text-brand-olive hover:underline">
          ← Team Management
        </Link>
        <p className="text-sm text-slate-500">This project was not found.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <Link href="/team-management" className="text-slate-500 hover:text-brand-olive">
            Team Management
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-900">{project.name}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {project.company?.logo_url ? (
              <Image src={project.company.logo_url} alt="" width={48} height={48} className="h-12 w-12 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-olive text-lg font-bold text-white">{(project.company?.name || project.name).charAt(0)}</div>
            )}
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">{project.name}</h1>
              <div className="mt-1 flex flex-wrap gap-1">
                {project.types.map((value) => {
                  const meta = PROJECT_TYPES.find((type) => type.value === value);
                  return (
                    <span key={value} className="inline-flex items-center gap-1.5 rounded-md bg-brand-cream px-2 py-0.5 text-xs font-medium text-brand-brown">
                      <span className={`h-2 w-2 rounded-full ${meta?.dot ?? "bg-slate-400"}`} />
                      {meta?.label ?? value}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
          <Link href={`/projects/${project.id}`} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Open project
          </Link>
        </div>
      </div>

      <ProjectTeam projectId={project.id} projectTypes={project.types} links={{ social: project.social_calendar_id, seo: project.seo_client_id, email: project.email_client_id }} />
    </div>
  );
}
