"use client";

import { PROJECT_STATUSES } from "@/lib/projectStatus";
import { FormEvent, useState, useRef, useCallback } from "react";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";

export type Contact = {
  id: string;
  company_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  job_title: string | null;
  is_primary: boolean;
  created_at: string | null;
};

export type Project = {
  id: string;
  company_id: string;
  primary_contact_id: string | null;
  name: string;
  description: string | null;
  status: string | null;
  processed_outcome: string | null;
  pipeline: string | null;
  value: number | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string | null;
};

function formatFullName(first: string | null, last: string | null): string {
  return [first ?? "", last ?? ""].join(" ").trim();
}

export function LogoUploadCard({
  companyId,
  logoUrl,
  companyName,
  onLogoUpdated,
}: {
  companyId: string;
  logoUrl: string | null;
  companyName: string;
  onLogoUpdated: (url: string | null) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      // Validate file type
      if (!file.type.startsWith("image/")) {
        setError("Please upload an image file.");
        return;
      }

      // Validate file size (max 2MB)
      if (file.size > 2 * 1024 * 1024) {
        setError("Image must be smaller than 2MB.");
        return;
      }

      setUploading(true);
      setError(null);

      try {
        // Upload to Supabase storage
        const fileExt = file.name.split(".").pop();
        const fileName = `${companyId}-${Date.now()}.${fileExt}`;
        const filePath = `company-logos/${fileName}`;

        const { error: uploadError } = await supabaseClient.storage
          .from("uploads")
          .upload(filePath, file, { upsert: true });

        if (uploadError) {
          setError(uploadError.message);
          setUploading(false);
          return;
        }

        // Get public URL
        const { data: urlData } = supabaseClient.storage
          .from("uploads")
          .getPublicUrl(filePath);

        const publicUrl = urlData?.publicUrl || null;

        // Update company record
        const { error: updateError } = await supabaseClient
          .from("companies")
          .update({ logo_url: publicUrl })
          .eq("id", companyId);

        if (updateError) {
          setError(updateError.message);
          setUploading(false);
          return;
        }

        onLogoUpdated(publicUrl);
        setUploading(false);
      } catch {
        setError("Failed to upload logo.");
        setUploading(false);
      }
    },
    [companyId, onLogoUpdated]
  );

  const handleRemoveLogo = useCallback(async () => {
    setUploading(true);
    setError(null);

    try {
      const { error: updateError } = await supabaseClient
        .from("companies")
        .update({ logo_url: null })
        .eq("id", companyId);

      if (updateError) {
        setError(updateError.message);
        setUploading(false);
        return;
      }

      onLogoUpdated(null);
      setUploading(false);
    } catch {
      setError("Failed to remove logo.");
      setUploading(false);
    }
  }, [companyId, onLogoUpdated]);

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white/90 p-4 text-xs shadow-[0_16px_40px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Company Logo</h2>
          <p className="text-[11px] text-slate-500">
            Upload a logo for this company.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* Logo preview */}
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt={`${companyName} logo`}
              fill
              className="object-contain p-2"
            />
          ) : (
            <svg
              className="h-8 w-8 text-slate-300"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </svg>
          )}
        </div>

        {/* Upload controls */}
        <div className="flex-1 space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center rounded-full border border-sky-200/80 bg-sky-600 px-3 py-1 text-[11px] font-medium text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading ? "Uploading..." : logoUrl ? "Change Logo" : "Upload Logo"}
            </button>
            {logoUrl && !uploading ? (
              <button
                type="button"
                onClick={handleRemoveLogo}
                className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 text-[11px] font-medium text-red-700 shadow-sm hover:bg-red-100"
              >
                Remove
              </button>
            ) : null}
          </div>
          <p className="text-[10px] text-slate-400">
            PNG, JPG, or SVG. Max 2MB.
          </p>
          {error ? <p className="text-[11px] text-red-600">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}

// Add Contact Modal Component
export function AddContactModal({
  companyId,
  onClose,
  onCreated,
}: {
  companyId: string;
  onClose: () => void;
  onCreated: (contact: Contact) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    const firstName = (formData.get("first_name") as string | null)?.trim();
    const lastName = (formData.get("last_name") as string | null)?.trim();
    const email = (formData.get("email") as string | null)?.trim();
    const phone = (formData.get("phone") as string | null)?.trim();
    const mobile = (formData.get("mobile") as string | null)?.trim();
    const jobTitle = (formData.get("job_title") as string | null)?.trim();
    const isPrimary = (formData.get("is_primary") as string | null) === "on";

    if (!firstName || !lastName) {
      setError("First and last name are required.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: insertError } = await supabaseClient
        .from("contacts")
        .insert({
          company_id: companyId,
          first_name: firstName,
          last_name: lastName,
          email: email || null,
          phone: phone || null,
          mobile: mobile || null,
          job_title: jobTitle || null,
          is_primary: isPrimary,
        })
        .select(
          "id, company_id, first_name, last_name, email, phone, mobile, job_title, is_primary, created_at",
        )
        .single();

      if (insertError || !data) {
        setError(insertError?.message ?? "Failed to create contact.");
        setLoading(false);
        return;
      }

      onCreated(data as Contact);
    } catch {
      setError("Failed to create contact.");
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Gradient bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-violet-500 to-purple-500" />
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-500 shadow-lg shadow-violet-500/25">
              <svg className="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M20 8v6M23 11h-6" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Add Contact</h2>
              <p className="text-[12px] text-slate-500">Add a new contact to this company</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="first_name" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                First Name *
              </label>
              <input
                id="first_name"
                name="first_name"
                type="text"
                required
                placeholder="John"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="last_name" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Last Name *
              </label>
              <input
                id="last_name"
                name="last_name"
                type="text"
                required
                placeholder="Doe"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
          </div>
          
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                placeholder="john@company.com"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mobile" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Mobile
              </label>
              <input
                id="mobile"
                name="mobile"
                type="tel"
                placeholder="+971 50 123 4567"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
          </div>
          
          <div className="grid gap-4 sm:grid-cols-2 items-end">
            <div className="space-y-1.5">
              <label htmlFor="job_title" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Job Title
              </label>
              <input
                id="job_title"
                name="job_title"
                type="text"
                placeholder="e.g. Tech Director"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 cursor-pointer hover:bg-violet-50 transition-colors">
              <input
                type="checkbox"
                name="is_primary"
                className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-sm text-slate-700">Primary Contact</span>
            </label>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
              {error}
            </div>
          )}
          
          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-5 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-purple-500 px-6 py-2.5 text-[13px] font-medium text-white shadow-lg shadow-violet-500/25 transition-all hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Adding...
                </>
              ) : (
                "Add Contact"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Add Project Modal Component  
export function AddProjectModal({
  companyId,
  contacts,
  onClose,
  onCreated,
}: {
  companyId: string;
  contacts: Contact[];
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusValue, setStatusValue] = useState<string>("New");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    const name = (formData.get("name") as string | null)?.trim();
    const description = (formData.get("description") as string | null)?.trim();
    const status = (formData.get("status") as string | null)?.trim();
    const pipeline = (formData.get("pipeline") as string | null)?.trim();
    const projectTypes = formData.getAll("project_types").map((value) => String(value).trim()).filter(Boolean);
    const valueRaw = (formData.get("value") as string | null)?.trim();
    const startDate = (formData.get("start_date") as string | null)?.trim();
    const dueDate = (formData.get("due_date") as string | null)?.trim();
    const primaryContactId = (formData.get("primary_contact_id") as string | null)?.trim() || null;

    if (!name) {
      setError("Project name is required.");
      return;
    }

    if (!projectTypes.length) {
      setError("Project type is required.");
      return;
    }

    let value: number | null = null;
    if (valueRaw) {
      const parsed = Number(valueRaw.replace(/,/g, ""));
      if (!Number.isNaN(parsed) && parsed >= 0) {
        value = parsed;
      }
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: insertError } = await supabaseClient
        .from("projects")
        .insert({
          company_id: companyId,
          primary_contact_id: primaryContactId,
          name,
          description: description || null,
          status: status || null,
          processed_outcome: null,
          pipeline: pipeline || null,
          project_types: projectTypes,
          value,
          start_date: startDate || null,
          due_date: dueDate || null,
        })
        .select(
          "id, company_id, primary_contact_id, name, description, status, processed_outcome, pipeline, value, start_date, due_date, created_at",
        )
        .single();

      if (insertError || !data) {
        setError(insertError?.message ?? "Failed to create project.");
        setLoading(false);
        return;
      }

      onCreated(data as Project);
    } catch {
      setError("Failed to create project.");
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl bg-white shadow-2xl flex flex-col">
        {/* Gradient bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 to-teal-500 shrink-0" />
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/25">
              <svg className="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                <path d="M12 11v6M9 14h6" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Add Project</h2>
              <p className="text-[12px] text-slate-500">Create a new project for this company</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="space-y-1.5">
            <label htmlFor="name" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Project Name *
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              placeholder="e.g. Website Redesign"
              className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Project Type Selection */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Project types * <span className="normal-case font-normal text-slate-500">(choose all that apply)</span>
            </label>
            <div className="grid grid-cols-3 gap-3">
              {[
                { value: "social_media_seo", label: "Social Media & SEO", color: "from-pink-500 to-fuchsia-500", icon: "📱" },
                { value: "performance_marketing", label: "Performance Marketing", color: "from-orange-500 to-red-500", icon: "🚀" },
                { value: "seo_aeo", label: "SEO & AEO", color: "from-emerald-500 to-green-500", icon: "🔍" },
                { value: "app_design", label: "App Design & Dev", color: "from-violet-500 to-purple-500", icon: "📲" },
                { value: "brand_development", label: "Brand Development", color: "from-amber-500 to-orange-500", icon: "🎨" },
                { value: "content_creation", label: "Content Creation", color: "from-rose-500 to-pink-500", icon: "✍️" },
                { value: "digital_marketing", label: "Digital Marketing", color: "from-cyan-500 to-blue-500", icon: "📊" },
                { value: "event_services", label: "Event Services", color: "from-emerald-500 to-teal-500", icon: "🎪" },
                { value: "studio_rental", label: "Studio / Production", color: "from-indigo-500 to-violet-500", icon: "🎬" },
                { value: "technical_assistance", label: "Technical Assistance", color: "from-slate-500 to-gray-600", icon: "🔧" },
                { value: "web_design", label: "Web Design & Dev", color: "from-blue-500 to-cyan-500", icon: "🌐" },
              ].map((type) => (
                <label
                  key={type.value}
                  className="relative cursor-pointer"
                >
                  <input
                    type="checkbox"
                    name="project_types"
                    value={type.value}
                    className="peer sr-only"
                  />
                  <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-slate-200 bg-white p-3 transition-all peer-checked:border-emerald-500 peer-checked:bg-emerald-50/50 peer-checked:shadow-lg peer-checked:shadow-emerald-500/10 hover:border-slate-300 hover:bg-slate-50">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br ${type.color} text-white text-base shadow-lg`}>
                      {type.icon}
                    </div>
                    <span className="text-[11px] font-semibold text-slate-700 text-center leading-tight">{type.label}</span>
                  </div>
                  <div className="absolute -top-1 -right-1 hidden h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white peer-checked:flex">
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  </div>
                </label>
              ))}
            </div>
          </div>
          
          <div className="space-y-1.5">
            <label htmlFor="description" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Description
            </label>
            <textarea
              id="description"
              name="description"
              rows={3}
              placeholder="Brief description of the project..."
              className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 resize-none"
            />
          </div>
          
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="status" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Status
              </label>
              <select
                id="status"
                name="status"
                value={statusValue}
                onChange={(e) => setStatusValue(e.target.value)}
                className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="">Select status</option>
                {PROJECT_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            
            
            <div className="space-y-1.5">
              <label htmlFor="value" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Value (AED)
              </label>
              <input
                id="value"
                name="value"
                type="number"
                min={0}
                step={100}
                placeholder="0"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-sm text-black placeholder:text-slate-400 shadow-sm focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>
          
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="start_date" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Start Date
              </label>
              <input
                id="start_date"
                name="start_date"
                type="date"
                className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="due_date" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Due Date
              </label>
              <input
                id="due_date"
                name="due_date"
                type="date"
                className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>
          
          <div className="space-y-1.5">
            <label htmlFor="primary_contact_id" className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Primary Contact
            </label>
            <select
              id="primary_contact_id"
              name="primary_contact_id"
              className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-black shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              defaultValue=""
            >
              <option value="">None</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {formatFullName(contact.first_name, contact.last_name) || "Contact"}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
              {error}
            </div>
          )}
          
          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-5 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-2.5 text-[13px] font-medium text-white shadow-lg shadow-emerald-500/25 transition-all hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Creating...
                </>
              ) : (
                "Create Project"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
