"use client";

import { useEffect, useState, useRef, useCallback, useSyncExternalStore } from "react";
import UserAvatar from "@/components/UserAvatar";
import { APPEARANCE_EVENT, APPEARANCE_KEY, PALETTES, parseAppearance, type ThemeMode } from "@/lib/appearance";
import { supabaseClient } from "@/lib/supabaseClient";
import { SOUND_OPTIONS, parseSoundPrefs, previewSound, readSoundPrefsRaw, saveSoundPrefs, subscribeSoundPrefs } from "@/lib/notificationSound";

interface ProfileState {
  fullName: string;
  email: string;
  avatarUrl: string | null;
}

function subscribeAppearance(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(APPEARANCE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(APPEARANCE_EVENT, onChange);
  };
}
function readAppearance() {
  try {
    return localStorage.getItem(APPEARANCE_KEY);
  } catch {
    return null;
  }
}

type DirectoryDetails = {
  username: string | null;
  job_title: string | null;
  mobile: string | null;
  linkedin_url: string | null;
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseClient.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" };
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F7F6F3] px-4 py-3">
      <span className="shrink-0 text-xs font-medium text-[#8F8D87]">{label}</span>
      <span className="min-w-0 truncate text-right text-sm font-medium text-[#111111]">{children}</span>
    </div>
  );
}

export default function ProfileSecurity({ section }: { section: "profile" | "settings" }) {
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCropModal, setShowCropModal] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [cropPosition, setCropPosition] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const cropContainerRef = useRef<HTMLDivElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState<string | null>(null);
  const [details, setDetails] = useState<DirectoryDetails | null>(null);
  const [jobTitle, setJobTitle] = useState("");
  const [mobile, setMobile] = useState("");
  const [linkedin, setLinkedin] = useState("");

  // Appearance: saved on this browser and applied to Cream's own pages (not the client portal or shared links).
  const savedAppearance = useSyncExternalStore(subscribeAppearance, readAppearance, () => null);
  const appearance = parseAppearance(savedAppearance);
  const themeMode = appearance.mode;
  const palette = appearance.palette;
  const soundPrefs = parseSoundPrefs(useSyncExternalStore(subscribeSoundPrefs, readSoundPrefsRaw, () => null));

  function saveAppearance(mode: ThemeMode, paletteId = palette) {
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ mode, palette: paletteId }));
      window.dispatchEvent(new Event(APPEARANCE_EVENT));
    } catch {
      /* storage unavailable */
    }
  }

  useEffect(() => {
    let isMounted = true;
    async function load() {
      const { data } = await supabaseClient.auth.getUser();
      const user = data.user;
      if (!isMounted || !user) { setProfile(null); return; }
      const meta = (user.user_metadata || {}) as Record<string, unknown>;
      const fn = (meta["first_name"] as string) || "";
      const ln = (meta["last_name"] as string) || "";
      const fullName = [fn, ln].filter(Boolean).join(" ") || user.email || "";
      setFirstName(fn);
      setLastName(ln);
      setProfile({ fullName, email: user.email ?? "", avatarUrl: (meta["avatar_url"] as string) || null });
      const res = await fetch("/api/profile", { headers: await authHeaders() }).catch(() => null);
      const json = res?.ok ? await res.json().catch(() => null) : null;
      if (!isMounted || !json?.profile) return;
      setDetails(json.profile);
      // The photo shown across Cream is the one saved on the user's record.
      if (json.profile.avatar_url) setProfile((current) => (current ? { ...current, avatarUrl: json.profile.avatar_url } : current));
      setJobTitle(json.profile.job_title ?? "");
      setMobile(json.profile.mobile ?? "");
      setLinkedin(json.profile.linkedin_url ?? "");
      // Arriving from the "Complete your profile" pop-up opens the form straight away.
      if (new URLSearchParams(window.location.search).get("edit") === "1") {
        setEditingName(true);
        setTimeout(() => document.getElementById("account-information")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      }
    }
    load();
    return () => { isMounted = false; };
  }, []);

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

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    setIsDragging(true);
    setDragStart({ x: touch.clientX - cropPosition.x, y: touch.clientY - cropPosition.y });
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return;
    const touch = e.touches[0];
    const newX = touch.clientX - dragStart.x;
    const newY = touch.clientY - dragStart.y;
    const maxOffset = 200 * zoom;
    setCropPosition({
      x: Math.max(-maxOffset, Math.min(maxOffset, newX)),
      y: Math.max(-maxOffset, Math.min(maxOffset, newY)),
    });
  };

  const handleCropSave = useCallback(async () => {
    if (!profile || !selectedImage || !canvasRef.current) return;
    setAvatarUploading(true);
    setAvatarError(null);
    setAvatarSuccess(null);
    try {
      const { data: { user } } = await supabaseClient.auth.getUser();
      if (!user) { setAvatarError("Not logged in"); return; }
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      img.onload = async () => {
        // Profile pictures are stored small (200x200 WebP) so they load fast everywhere.
        canvas.width = 200;
        canvas.height = 200;
        const size = Math.min(img.width, img.height) / zoom;
        const scale = Math.min(img.width, img.height) / 200;
        const sx = (img.width - size) / 2 - (cropPosition.x * scale / zoom);
        const sy = (img.height - size) / 2 - (cropPosition.y * scale / zoom);
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 200, 200);
        canvas.toBlob(async (blob) => {
          if (!blob) { setAvatarError("Failed to process image"); setAvatarUploading(false); return; }
          const path = `${user.id}/${Date.now()}.webp`;
          // Upload to 'user-avatar' bucket
          const uploadResult = await supabaseClient.storage.from("user-avatar").upload(path, blob, { upsert: true, contentType: "image/webp" });
          if (uploadResult.error) {
            setAvatarError(`Upload failed: ${uploadResult.error.message}`);
            setAvatarUploading(false);
            return;
          }
          const { data: { publicUrl } } = supabaseClient.storage.from("user-avatar").getPublicUrl(path);
          const { error: updateError } = await supabaseClient.auth.updateUser({ data: { avatar_url: publicUrl } });
          await fetch("/api/profile", { method: "PATCH", headers: await authHeaders(), body: JSON.stringify({ avatar_url: publicUrl }) }).catch(() => null);
          if (updateError) { setAvatarError(updateError.message); setAvatarUploading(false); return; }
          setProfile({ ...profile, avatarUrl: publicUrl });
          setAvatarSuccess("Profile photo updated!");
          setShowCropModal(false);
          setSelectedImage(null);
          setAvatarUploading(false);
        }, "image/webp", 0.85);
      };
      img.src = selectedImage;
    } catch (err) {
      setAvatarError("Unexpected error uploading avatar");
      setAvatarUploading(false);
    }
  }, [profile, selectedImage, zoom, cropPosition]);

  const handleRemovePhoto = async () => {
    if (!profile) return;
    setAvatarUploading(true);
    try {
      const { error } = await supabaseClient.auth.updateUser({ data: { avatar_url: null } });
      await fetch("/api/profile", { method: "PATCH", headers: await authHeaders(), body: JSON.stringify({ avatar_url: null }) }).catch(() => null);
      if (error) { setAvatarError(error.message); return; }
      setProfile({ ...profile, avatarUrl: null });
      setAvatarSuccess("Profile photo removed");
    } catch (err) {
      setAvatarError("Failed to remove photo");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    if (newPassword.length < 6) { setPasswordError("Password must be at least 6 characters"); return; }
    if (newPassword !== confirmPassword) { setPasswordError("Passwords do not match"); return; }
    setPasswordSaving(true);
    try {
      const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
      if (error) { setPasswordError(error.message); return; }
      setPasswordSuccess("Password updated successfully!");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPasswordError("Failed to update password");
    } finally {
      setPasswordSaving(false);
    }
  };

  if (!profile) return <div className="flex min-h-[40vh] items-center justify-center text-sm text-[#8F8D87]">Loading profile...</div>;

  return (
    <div className="space-y-6">
      {section === "profile" ? (
        <>
      {/* Profile Photo Section */}
      <div className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-6">
        <h3 className="text-[15px] font-semibold text-[#111111]">Profile Photo</h3>
        <p className="mt-1 text-xs text-[#8F8D87]">Upload a profile photo. Supported formats: JPG, PNG, WEBP.</p>
        <div className="mt-4 flex items-center gap-6">
          <div className="relative">
            <UserAvatar name={profile.fullName || "U"} url={profile.avatarUrl || null} size="h-24 w-24 text-2xl" ringed />
          </div>
          <div className="space-y-3">
            <div className="flex gap-2">
              <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#ECEAE4] bg-white px-4 py-2 text-sm font-medium text-[#55544F] shadow-sm hover:bg-[#F7F6F3] ${avatarUploading ? "cursor-not-allowed opacity-50" : ""}`}>
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
                {avatarUploading ? "Uploading..." : "Upload Photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileSelect} disabled={avatarUploading} />
              </label>
              {profile.avatarUrl && (
                <button onClick={handleRemovePhoto} disabled={avatarUploading} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#F3D3D0] bg-white px-4 text-sm font-medium text-[#B3261E] hover:bg-[#FDF3F2] disabled:opacity-40">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                  Remove
                </button>
              )}
            </div>
            {avatarError && <p className="text-xs text-[#B3261E]">{avatarError}</p>}
            {avatarSuccess && <p className="text-xs text-[#3B7A1E]">{avatarSuccess}</p>}
          </div>
        </div>
      </div>

      {/* Account Info */}
      <div id="account-information" className="scroll-mt-4 portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-[#111111]">Account Information</h3>
            <p className="mt-1 text-xs text-[#8F8D87]">How you appear across Cream and in the team Directory.</p>
          </div>
          {!editingName && (
            <button
              onClick={() => { setEditingName(true); setNameError(null); setNameSuccess(null); }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#ECEAE4] bg-white px-4 text-[13px] font-medium text-[#111111] hover:bg-[#F7F6F3]"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
              Edit
            </button>
          )}
        </div>
        <div className="mt-4 space-y-3">
          {editingName ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">First Name</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60"
                    placeholder="First name"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Last Name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60"
                    placeholder="Last name"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Job title</label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60"
                    placeholder="e.g. Account Manager"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Mobile number</label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60"
                    placeholder="+971 50 123 4567"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">LinkedIn profile</label>
                <input
                  type="url"
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                  className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60"
                  placeholder="linkedin.com/in/your-name"
                />
              </div>
              <p className="text-xs text-[#8F8D87]">Your username is made from your first and last name and updates when you change your name.</p>
              {nameError && <p className="text-xs text-[#B3261E]">{nameError}</p>}
              {nameSuccess && <p className="text-xs text-[#3B7A1E]">{nameSuccess}</p>}
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    if (!firstName.trim()) { setNameError("First name is required."); return; }
                    setNameSaving(true); setNameError(null); setNameSuccess(null);
                    try {
                      const { error } = await supabaseClient.auth.updateUser({
                        data: { first_name: firstName.trim(), last_name: lastName.trim() },
                      });
                      if (error) { setNameError(error.message); return; }
                      const newFullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
                      const res = await fetch("/api/profile", {
                        method: "PATCH",
                        headers: await authHeaders(),
                        body: JSON.stringify({ full_name: newFullName, job_title: jobTitle, mobile, linkedin_url: linkedin }),
                      });
                      const json = await res.json().catch(() => null);
                      if (!res.ok || !json?.profile) { setNameError(json?.error || "Could not save your details."); return; }
                      setDetails(json.profile);
      // The photo shown across Cream is the one saved on the user's record.
      if (json.profile.avatar_url) setProfile((current) => (current ? { ...current, avatarUrl: json.profile.avatar_url } : current));
                      setLinkedin(json.profile.linkedin_url ?? "");
                      setProfile(p => p ? { ...p, fullName: newFullName } : p);
                      setNameSuccess("Your details are saved.");
                      setEditingName(false);
                    } catch { setNameError("Failed to update name."); }
                    finally { setNameSaving(false); }
                  }}
                  disabled={nameSaving}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:bg-black disabled:opacity-40"
                >
                  {nameSaving ? "Saving…" : "Save details"}
                </button>
                <button
                  onClick={() => { setEditingName(false); setNameError(null); setNameSuccess(null); }}
                  className="h-10 rounded-full border border-[#ECEAE4] bg-white px-4 text-sm font-medium text-[#111111] hover:bg-[#F7F6F3]"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <DetailRow label="Username">{details?.username ? `@${details.username}` : <span className="text-[#A8A6A0]">Not set</span>}</DetailRow>
              <DetailRow label="Full Name">{profile.fullName}</DetailRow>
              <DetailRow label="Job title">{details?.job_title || <span className="text-[#A8A6A0]">Not added</span>}</DetailRow>
              <DetailRow label="Email">{profile.email}</DetailRow>
              <DetailRow label="Mobile number">{details?.mobile || <span className="text-[#A8A6A0]">Not added</span>}</DetailRow>
              <DetailRow label="LinkedIn">
                {details?.linkedin_url ? (
                  <a href={details.linkedin_url} target="_blank" rel="noreferrer" className="text-brand-olive hover:underline">{details.linkedin_url.replace(/^https?:\/\/(www\.)?/, "")}</a>
                ) : <span className="text-[#A8A6A0]">Not added</span>}
              </DetailRow>
              {nameSuccess && <p className="text-xs text-[#3B7A1E]">{nameSuccess}</p>}
            </>
          )}
        </div>
      </div>

        </>
      ) : (
        <>
      {/* Password Change Section */}
      <div className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-6">
        <h3 className="text-[15px] font-semibold text-[#111111]">Change Password</h3>
        <p className="mt-1 text-xs text-[#8F8D87]">Update your account password for security.</p>
        <form onSubmit={handlePasswordChange} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">New Password</label>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={6} className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60" placeholder="••••••••" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Confirm Password</label>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={6} className="mt-1.5 block h-11 w-full rounded-xl border border-[#ECEAE4] bg-white px-3.5 text-sm text-[#111111] focus:border-[color:var(--g-8db33a)] focus:outline-none focus:ring-2 focus:ring-[color:var(--g-d4f26a)]/60" placeholder="••••••••" />
            </div>
          </div>
          {passwordError && <p className="text-xs text-[#B3261E]">{passwordError}</p>}
          {passwordSuccess && <p className="text-xs text-[#3B7A1E]">{passwordSuccess}</p>}
          <button type="submit" disabled={passwordSaving} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:bg-black disabled:opacity-40">
            {passwordSaving ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>

      {/* Appearance Settings */}
      <div className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-6">
        <h3 className="text-[15px] font-semibold text-[#111111]">Appearance</h3>
        <p className="mt-1 text-xs text-[#8F8D87]">Choose how Cream looks for you.</p>
        <div className="mt-4">
          <label className="mb-3 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Theme</label>
          <div className="grid gap-3 sm:grid-cols-3">
            {([
              { id: "light", label: "Light", note: "Cream as it is now", canvas: "bg-[#F4F3EF]", card: "bg-white", bar: "bg-[color:var(--g-d4f26a)]" },
              { id: "dark", label: "Dark", note: "Dark backgrounds, same greens", canvas: "bg-[#141413]", card: "bg-[#2A2A28]", bar: "bg-[color:var(--g-d4f26a)]" },
              { id: "custom", label: "Custom", note: "Swap the greens for another colour", canvas: "bg-[#F4F3EF]", card: "bg-white", bar: "" },
            ] as const).map((option) => {
              const selected = themeMode === option.id;
              const chosen = PALETTES.find((p) => p.id === palette) ?? PALETTES[0];
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => saveAppearance(option.id)}
                  className={`rounded-2xl border-2 p-3 text-left transition-colors ${selected ? "border-[color:var(--g-8db33a)] bg-[color:var(--g-f5fbe3)]" : "border-[#ECEAE4] bg-white hover:border-[#D9D7D0]"}`}
                >
                  <span className={`flex h-20 items-end gap-1.5 rounded-xl p-2.5 ${option.canvas}`}>
                    <span className={`flex h-full flex-1 flex-col justify-between rounded-lg p-2 ${option.card}`}>
                      <span className={`h-1.5 w-2/3 rounded-full ${option.id === "dark" ? "bg-white/20" : "bg-[#ECEAE4]"}`} />
                      <span className={`h-2 w-full rounded-full ${option.bar}`} style={option.id === "custom" ? { background: chosen.light } : undefined} />
                    </span>
                    <span className="h-full w-6 rounded-lg" style={{ background: option.id === "custom" ? chosen.tab : "#7CB342" }} />
                  </span>
                  <span className={`mt-2.5 block text-sm font-medium ${selected ? "text-[color:var(--g-3b6212)]" : "text-[#111111]"}`}>{option.label}</span>
                  <span className="block text-[12px] text-[#8F8D87]">{option.note}</span>
                </button>
              );
            })}
          </div>

          {themeMode === "custom" && (
            <div className="mt-5">
              <label className="mb-3 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Colour palette</label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {PALETTES.map((p) => {
                  const selected = palette === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => saveAppearance("custom", p.id)}
                      className={`rounded-2xl border-2 p-3 text-left transition-colors ${selected ? "border-[#111111]" : "border-[#ECEAE4] hover:border-[#D9D7D0]"}`}
                    >
                      <span className="flex -space-x-1.5">
                        {[p.light, p.accent, p.tab].map((colour) => (
                          <span key={colour} className="h-7 w-7 rounded-full border-2 border-white" style={{ background: colour }} />
                        ))}
                      </span>
                      <span className="mt-2 block text-[13px] font-medium text-[#111111]">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className="mt-4 text-xs text-[#8F8D87]">
            {themeMode === "dark"
              ? "Dark mode is on its way. Cream shows in Light until it's ready."
              : "Saved on this browser. The client portal always keeps Cream's own colours."}
          </p>
        </div>
      </div>

      {/* Notification sounds */}
      <div className="portal-rise rounded-[24px] border border-[#ECEAE4] bg-white p-6">
        <h3 className="text-[15px] font-semibold text-[#111111]">Notification Sounds</h3>
        <p className="mt-1 text-xs text-[#8F8D87]">Pick the sound Cream plays. Tap a sound to hear it.</p>
        <div className="mt-4 space-y-5">
          {([
            { key: "notifications", label: "Notifications" },
            { key: "chat", label: "Team chat messages" },
          ] as const).map((row) => (
            <div key={row.key}>
              <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">{row.label}</label>
              <div className="flex flex-wrap gap-2">
                {SOUND_OPTIONS.map((option) => {
                  const selected = soundPrefs[row.key] === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        saveSoundPrefs({ ...soundPrefs, [row.key]: option.id });
                        previewSound(option.id);
                      }}
                      className={`cream-compact inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium transition-colors ${selected ? "border-[color:var(--g-8db33a)] bg-[color:var(--g-f5fbe3)] text-[color:var(--g-3b6212)]" : "border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
                    >
                      {option.id === "off" ? (
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M11 5 6 9H2v6h4l5 4z" /><path d="m22 9-6 6" /><path d="m16 9 6 6" /></svg>
                      ) : (
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M11 5 6 9H2v6h4l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /></svg>
                      )}
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-xs text-[#8F8D87]">Saved on this browser.</p>
        </div>
      </div>

        </>
      )}

      {/* Crop Modal */}
      {showCropModal && selectedImage && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30">
          <div className="w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-[#111111]">Crop Photo</h3>
            <p className="mt-1 text-xs text-[#8F8D87]">Adjust the crop area for your profile photo.</p>
            <div 
              ref={cropContainerRef}
              className="relative mt-4 flex h-64 items-center justify-center overflow-hidden rounded-2xl bg-[#141413] cursor-move select-none"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleMouseUp}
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
            <p className="mt-2 text-center text-[10px] text-[#8F8D87]">Drag to reposition • Use slider to zoom</p>
            <div className="mt-3">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">Zoom</label>
              <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} className="mt-1 w-full accent-[color:var(--g-8db33a)]" />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => { setShowCropModal(false); setSelectedImage(null); }} className="h-10 rounded-full border border-[#ECEAE4] bg-white px-4 text-sm font-medium text-[#111111] hover:bg-[#F7F6F3]">Cancel</button>
              <button onClick={handleCropSave} disabled={avatarUploading} className="h-10 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:bg-black disabled:opacity-40">
                {avatarUploading ? "Saving..." : "Save Photo"}
              </button>
            </div>
          </div>
        </div>
      )}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
