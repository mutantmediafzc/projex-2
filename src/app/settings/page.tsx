import ProfileSecurity from "@/app/profile/ProfileSecurity";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Personal Settings</h1>
        <p className="mt-1 text-sm text-slate-500">Password, appearance and notification sounds</p>
      </div>
      <ProfileSecurity section="settings" />
    </div>
  );
}
