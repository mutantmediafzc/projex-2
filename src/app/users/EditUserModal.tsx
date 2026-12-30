"use client";

import { FormEvent, useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";

type UserRow = {
  id: string;
  email: string | null;
  role: string | null;
  firstName: string | null;
  lastName: string | null;
  designation: string | null;
  is_active?: boolean;
  avatar_url?: string | null;
};

interface Props {
  user: UserRow;
  onClose: () => void;
}

/** The signed-in user's token, for the team member API (Admins only). */
async function authHeaders(json = false): Promise<Record<string, string>> {
  const { data } = await supabaseClient.auth.getSession();
  return { ...(json ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${data.session?.access_token ?? ""}` };
}

export default function EditUserModal({ user, onClose }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [firstName, setFirstName] = useState(user.firstName || "");
  const [lastName, setLastName] = useState(user.lastName || "");
  const [email, setEmail] = useState(user.email || "");
  const [designation, setDesignation] = useState(user.designation || "");
  const [mounted, setMounted] = useState(false);
  const [role, setRole] = useState(user.role || "staff");
  const { isSuperAdmin, isOwner } = useUserRole();
  // Admins can set Staff or Admin; only Super Admins can make or change a Super Admin.
  // Admins set Staff or Admin; Super Admins also Super Admin; only Owners make or change an Owner.
  const roleLocked = (user.role === "owner" && !isOwner) || (user.role === "super_admin" && !isSuperAdmin);
  const [isActive, setIsActive] = useState(user.is_active !== false);
  const [lineManagerId, setLineManagerId] = useState("");
  const [office, setOffice] = useState<"dubai" | "remote">("dubai");
  const [managerOptions, setManagerOptions] = useState<{ id: string; full_name: string | null }[]>([]);

  // Password reset state
  const [resettingPassword, setResettingPassword] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);

  // Profile photo state
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [showCropModal, setShowCropModal] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [cropPosition, setCropPosition] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Load user's avatar and current user role on mount
  useEffect(() => {
    async function loadData() {
      try {
        // Load avatar
        const response = await fetch(`/api/users/${user.id}`, { headers: await authHeaders() });
        if (response.ok) {
          const data = await response.json();
          setAvatarUrl(data.avatar_url || null);
        }
        
        // Job title: users.job_title, the one job title used across Cream.
        const { data: row } = await supabaseClient.from("users").select("job_title, line_manager_id, office").eq("id", user.id).maybeSingle();
        setDesignation((row?.job_title as string | null) ?? "");
        setLineManagerId((row?.line_manager_id as string | null) ?? "");
        setOffice((row?.office as string | null) === "remote" ? "remote" : "dubai");

        // Line manager options: active team members, A to Z, not this person.
        const { data: people } = await supabaseClient.from("users").select("id, full_name").eq("is_active", true).order("full_name");
        setManagerOptions(((people ?? []) as { id: string; full_name: string | null }[]).filter((person) => person.id !== user.id && person.full_name));

        // Load current user's role
        const { data: { user: currentUser } } = await supabaseClient.auth.getUser();
        if (currentUser) {
          const meta = (currentUser.user_metadata || {}) as Record<string, unknown>;
          setCurrentUserRole((meta.role as string) || "staff");
        }
      } catch (err) {
        console.error("Failed to load data:", err);
      }
    }
    loadData();
  }, [user.id]);

  useEffect(() => {
    setMounted(true);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleResetPassword = async () => {
    if (newPassword.length < 8) {
      setError("The password needs at least 8 characters.");
      return;
    }
    setResettingPassword(true);
    setError(null);
    try {
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const response = await fetch(`/api/users/${user.id}/set-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionData.session?.access_token ?? ""}` },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Couldn't set the password.");
      } else {
        setSuccess("Password set. Share it with them privately.");
        setShowResetConfirm(false);
        setNewPassword("");
        setShowPassword(false);
        setTimeout(() => setSuccess(null), 3000);
      }
    } catch {
      setError("Network error while setting the password.");
    } finally {
      setResettingPassword(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAvatarError("Please select a JPG, PNG, or WEBP image");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setSelectedImage(ev.target?.result as string);
      setShowCropModal(true);
      setCropPosition({ x: 0, y: 0 });
      setZoom(1);
    };
    reader.readAsDataURL(file);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - cropPosition.x, y: e.clientY - cropPosition.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const newX = e.clientX - dragStart.x;
    const newY = e.clientY - dragStart.y;
    const maxOffset = 200 * zoom;
    setCropPosition({
      x: Math.max(-maxOffset, Math.min(maxOffset, newX)),
      y: Math.max(-maxOffset, Math.min(maxOffset, newY)),
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleCropSave = useCallback(async () => {
    if (!selectedImage || !canvasRef.current) return;
    setAvatarUploading(true);
    setAvatarError(null);
    try {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      img.onload = async () => {
        canvas.width = 256;
        canvas.height = 256;
        const size = Math.min(img.width, img.height) / zoom;
        const scale = Math.min(img.width, img.height) / 256;
        const sx = (img.width - size) / 2 - (cropPosition.x * scale / zoom);
        const sy = (img.height - size) / 2 - (cropPosition.y * scale / zoom);
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 256, 256);
        canvas.toBlob(async (blob) => {
          if (!blob) { setAvatarError("Failed to process image"); setAvatarUploading(false); return; }
          const path = `${user.id}/${Date.now()}.webp`;
          const uploadResult = await supabaseClient.storage.from("user-avatar").upload(path, blob, { upsert: true, contentType: "image/webp" });
          if (uploadResult.error) {
            setAvatarError(`Upload failed: ${uploadResult.error.message}`);
            setAvatarUploading(false);
            return;
          }
          const { data: { publicUrl } } = supabaseClient.storage.from("user-avatar").getPublicUrl(path);
          
          // Update user's avatar via API
          const response = await fetch(`/api/users/${user.id}`, {
            method: "PATCH",
            headers: await authHeaders(true),
            body: JSON.stringify({ avatar_url: publicUrl }),
          });
          
          if (!response.ok) {
            setAvatarError("Failed to save avatar");
            setAvatarUploading(false);
            return;
          }
          
          setAvatarUrl(publicUrl);
          setShowCropModal(false);
          setSelectedImage(null);
          setAvatarUploading(false);
          setSuccess("Profile photo updated!");
          setTimeout(() => setSuccess(null), 2000);
        }, "image/webp", 0.85);
      };
      img.src = selectedImage;
    } catch (err) {
      setAvatarError("Unexpected error uploading avatar");
      setAvatarUploading(false);
    }
  }, [selectedImage, zoom, cropPosition, user.id]);

  const handleRemovePhoto = async () => {
    setAvatarUploading(true);
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: await authHeaders(true),
        body: JSON.stringify({ avatar_url: null }),
      });
      if (!response.ok) {
        setAvatarError("Failed to remove photo");
        return;
      }
      setAvatarUrl(null);
      setSuccess("Profile photo removed");
      setTimeout(() => setSuccess(null), 2000);
    } catch (err) {
      setAvatarError("Failed to remove photo");
    } finally {
      setAvatarUploading(false);
    }
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!firstName.trim() || !lastName.trim() || !designation.trim()) {
      setError("First name, last name and job title are required.");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionData.session?.access_token ?? ""}` },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          ...(canResetPassword && email.trim().toLowerCase() !== (user.email || "").toLowerCase() ? { email: email.trim() } : {}),
          designation: designation.trim(),
          jobTitle: designation.trim(),
          role,
          is_active: isActive,
          lineManagerId: lineManagerId || null,
          office,
        }),
      });

      const json = await response.json().catch(() => null);

      if (!response.ok) {
        setError(json?.error ?? "Failed to update user");
      } else {
        setSuccess("User updated successfully!");
        setTimeout(() => {
          onClose();
          router.refresh();
        }, 1500);
      }
    } catch (err) {
      setError("Network or server error while updating user.");
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleActive() {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: await authHeaders(true),
        body: JSON.stringify({ is_active: !isActive }),
      });

      if (response.ok) {
        setIsActive(!isActive);
        setSuccess(`User ${!isActive ? "activated" : "deactivated"} successfully!`);
        setTimeout(() => {
          setSuccess(null);
          router.refresh();
        }, 1000);
      } else {
        const json = await response.json().catch(() => null);
        setError(json?.error ?? "Failed to update user status");
      }
    } catch (err) {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
  const initials = `${(firstName || user.firstName || "U").charAt(0)}${(lastName || user.lastName || "").charAt(0)}`.toUpperCase();
  const canResetPassword = currentUserRole === "admin" || currentUserRole === "super_admin" || currentUserRole === "owner";

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label="Edit team member" className="flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900">Edit team member</h2>
            <p className="truncate text-sm text-slate-600">{user.email}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
            {/* Photo */}
            <div className="flex items-center gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive text-lg font-semibold text-white">
                {avatarUrl ? <Image src={avatarUrl} alt="" width={64} height={64} className="h-full w-full object-cover" /> : initials}
              </span>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap gap-2">
                  <label
                    className={`inline-flex cursor-pointer items-center rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 ${avatarUploading ? "pointer-events-none opacity-50" : ""}`}
                  >
                    {avatarUploading ? "Uploading..." : avatarUrl ? "Change photo" : "Upload photo"}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileSelect} disabled={avatarUploading} />
                  </label>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      disabled={avatarUploading}
                      className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500">JPG, PNG or WEBP, up to 5 MB.</p>
                {avatarError && <p className="text-xs text-rose-600">{avatarError}</p>}
              </div>
            </div>

            {/* Details */}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={label}>First name</span>
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required className={field} />
              </label>
              <label className="block">
                <span className={label}>Last name</span>
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} required className={field} />
              </label>
            </div>
            {canResetPassword && (
              <label className="block">
                <span className={label}>Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" className={field} />
                <span className="mt-1.5 block text-xs text-slate-500">They sign in to Cream with this email.</span>
              </label>
            )}
            <label className="block">
              <span className={label}>Job title</span>
              <input value={designation} onChange={(e) => setDesignation(e.target.value)} required placeholder="e.g. Social Media Specialist" className={field} />
            </label>
            <label className="block">
              <span className={label}>Role</span>
              <select value={role} onChange={(e) => setRole(e.target.value)} required disabled={roleLocked} className={`${field} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500`}>
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
                {(isSuperAdmin || role === "super_admin") && <option value="super_admin">Super Admin</option>}
                {(isOwner || role === "owner") && <option value="owner">Owner</option>}
              </select>
              {roleLocked && <span className="mt-1 block text-xs text-slate-500">Only an Owner can change an Owner, and only a Super Admin or Owner can change a Super Admin.</span>}
            </label>
            <label className="block">
              <span className={label}>Office</span>
              <select value={office} onChange={(e) => setOffice(e.target.value === "remote" ? "remote" : "dubai")} className={field}>
                <option value="dubai">Dubai Office</option>
                <option value="remote">Remote</option>
              </select>
            </label>
            <label className="block">
              <span className={label}>Line manager</span>
              <select value={lineManagerId} onChange={(e) => setLineManagerId(e.target.value)} className={field}>
                <option value="">No line manager</option>
                {managerOptions.map((person) => (
                  <option key={person.id} value={person.id}>{person.full_name}</option>
                ))}
              </select>
              <span className="mt-1.5 block text-xs text-slate-500">Approves their leave first. With no line manager, Admins approve.</span>
            </label>

            {/* Account */}
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Account active</p>
                  <p className="text-xs text-slate-500">{isActive ? "Can sign in to Cream." : "Deactivated: cannot sign in."}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  aria-label="Account active"
                  onClick={handleToggleActive}
                  disabled={loading}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${isActive ? "bg-brand-olive" : "bg-slate-300"}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${isActive ? "translate-x-[22px]" : "translate-x-0.5"}`} />
                </button>
              </div>
              {canResetPassword && (
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Password</p>
                      <p className="text-xs text-slate-500">{showResetConfirm ? "At least 8 characters. Share it with them privately." : "Set a new password for them."}</p>
                    </div>
                    {!showResetConfirm && (
                      <button
                        type="button"
                        onClick={() => setShowResetConfirm(true)}
                        className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        Set password
                      </button>
                    )}
                  </div>
                  {showResetConfirm && (
                    <div className="space-y-2">
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          autoComplete="new-password"
                          placeholder="New password"
                          className={`${field} pr-16`}
                        />
                        <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-xs font-semibold text-brand-olive hover:bg-brand-olive-tint">
                          {showPassword ? "Hide" : "Show"}
                        </button>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => { setShowResetConfirm(false); setNewPassword(""); setShowPassword(false); }}
                          disabled={resettingPassword}
                          className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleResetPassword}
                          disabled={resettingPassword || newPassword.length < 8}
                          className="rounded-full bg-brand-brown px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {resettingPassword ? "Saving..." : "Save password"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            {success && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>}
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-3">
            <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !!success}
              className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Crop Modal */}
      {showCropModal && selectedImage && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/30">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-900">Crop Photo</h3>
            <p className="mt-1 text-xs text-slate-500">Adjust the crop area for the profile photo.</p>
            <div 
              className="relative mt-4 flex h-64 items-center justify-center overflow-hidden rounded-xl bg-slate-900 cursor-move select-none"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              <img 
                src={selectedImage} 
                alt="Preview" 
                className="max-h-full max-w-full object-contain pointer-events-none" 
                style={{ 
                  transform: `translate(${cropPosition.x}px, ${cropPosition.y}px) scale(${zoom})`,
                  transition: isDragging ? 'none' : 'transform 0.1s ease-out'
                }} 
                draggable={false}
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-48 w-48 rounded-full border-4 border-white/80 shadow-lg ring-[9999px] ring-black/40" />
              </div>
            </div>
            <p className="mt-2 text-center text-[10px] text-slate-500">Drag to reposition • Use slider to zoom</p>
            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-700">Zoom</label>
              <input type="range" min="0.25" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} className="mt-1 w-full accent-brand-olive" />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => { setShowCropModal(false); setSelectedImage(null); }} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={handleCropSave} disabled={avatarUploading} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                {avatarUploading ? "Saving..." : "Save Photo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
