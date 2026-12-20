"use client";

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
  const [editing, setEditing] = useState(false);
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
        setEditing(false);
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
      setEditing(false);
    } catch {
      setError("Failed to remove logo.");
      setUploading(false);
    }
  }, [companyId, onLogoUpdated]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Logo</h2>
        <button
          type="button"
          onClick={() => {
            setEditing((value) => !value);
            setError(null);
          }}
          aria-label={editing ? "Done editing logo" : "Edit logo"}
          aria-pressed={editing}
          className={`rounded-lg p-1.5 hover:bg-brand-olive-tint ${editing ? "bg-brand-olive-tint text-brand-brown" : "text-brand-olive"}`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
          {logoUrl ? (
            <Image src={logoUrl} alt={`${companyName} logo`} fill sizes="80px" className="object-contain p-2" />
          ) : (
            <svg className="h-8 w-8 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </svg>
          )}
        </div>
        {editing ? (
          <div className="min-w-0 flex-1 space-y-2">
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="rounded-full bg-brand-brown px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {uploading ? "Uploading..." : logoUrl ? "Change" : "Upload"}
              </button>
              {logoUrl && !uploading && (
                <button type="button" onClick={handleRemoveLogo} className="rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                  Remove
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">PNG, JPG or SVG, up to 2 MB.</p>
          </div>
        ) : (
          !logoUrl && <p className="text-sm text-slate-500">No logo yet.</p>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-rose-700">{error}</p>}
    </section>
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
