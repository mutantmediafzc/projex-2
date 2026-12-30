"use client";

import { useState, useRef, useCallback } from "react";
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
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
          {logoUrl ? (
            <Image src={logoUrl} alt={`${companyName} logo`} fill sizes="80px" className="object-cover" />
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
