import UserAvatar from "@/components/UserAvatar";

export type TeamUser = { id: string; full_name: string | null; avatar_url: string | null };

/** Overlapping round photos of the people in the given roles, each person once; hover shows the name and role. */
export default function TeamStack({ roles, users }: { roles: { label: string; ids: string[] | null | undefined }[]; users: Map<string, TeamUser> }) {
  const people: { user: TeamUser; roles: string[] }[] = [];
  for (const role of roles) {
    for (const id of role.ids ?? []) {
      const user = users.get(id);
      if (!user) continue;
      const existing = people.find((entry) => entry.user.id === id);
      if (existing) existing.roles.push(role.label);
      else people.push({ user, roles: [role.label] });
    }
  }
  if (people.length === 0) return <span className="whitespace-nowrap text-slate-400">No one assigned</span>;
  return (
    <div className="flex -space-x-2">
      {people.map(({ user, roles: userRoles }) => (
        <span key={user.id} title={`${user.full_name ?? "Team member"} · ${userRoles.join(", ")}`} className="relative rounded-full">
          <UserAvatar name={user.full_name} url={user.avatar_url} size="h-9 w-9 text-xs" ringed />
        </span>
      ))}
    </div>
  );
}
