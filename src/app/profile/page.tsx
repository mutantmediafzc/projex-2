import ProfileSecurity from "./ProfileSecurity";

export default function ProfilePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Profile</h1>
        <p className="mt-1 text-sm text-slate-500">Your photo and how you appear across Cream</p>
      </div>
      <ProfileSecurity section="profile" />
    </div>
  );
}
