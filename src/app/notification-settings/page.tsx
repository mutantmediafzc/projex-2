"use client";

import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import UserAvatar from "@/components/UserAvatar";
import { NOTIFICATION_DEFINITIONS, type NotificationDefinition, type NotificationSetting } from "@/lib/notificationSettings";

type Staff = { id: string; name: string; avatar: string | null; title: string | null };

function Toggle({ on, onChange, label }: { on: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-brand-olive" : "bg-slate-300"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
    </button>
  );
}

function Chip({ on, label, help, onClick }: { on: boolean; label: string; help?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={help}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
        on ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
      }`}
    >
      {on && (
        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" aria-hidden>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
      {label}
    </button>
  );
}

function NotificationCard({
  definition,
  setting,
  staff,
  saving,
  onChange,
}: {
  definition: NotificationDefinition;
  setting: NotificationSetting;
  staff: Staff[];
  saving: boolean;
  onChange: (next: NotificationSetting) => void;
}) {
  const [adding, setAdding] = useState("");
  const toggleIn = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  const byId = new Map(staff.map((person) => [person.id, person]));
  const nobody = setting.enabled && !setting.roles.length && !setting.audiences.length && !setting.user_ids.length;

  return (
    <div className="border-b border-slate-100 px-5 py-4 last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{definition.label}</p>
          <p className="text-sm text-slate-500">{definition.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {saving && <span className="text-xs text-slate-400">Saving…</span>}
          <Toggle on={setting.enabled} onChange={(enabled) => onChange({ ...setting, enabled })} label={`${definition.label} on or off`} />
        </div>
      </div>

      {setting.enabled && (
        <div className="mt-3 space-y-3">
          {definition.audienceOptions && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Notify</p>
              <div className="flex flex-wrap gap-1.5">
                {definition.audienceOptions.map((option) => (
                  <Chip key={option.key} on={setting.audiences.includes(option.key)} label={option.label} help={option.help} onClick={() => onChange({ ...setting, audiences: toggleIn(setting.audiences, option.key) })} />
                ))}
              </div>
            </div>
          )}
          {definition.roleOptions && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Client team roles</p>
              <div className="flex flex-wrap gap-1.5">
                {definition.roleOptions.map((option) => (
                  <Chip key={option.key} on={setting.roles.includes(option.key)} label={option.label} help={option.help} onClick={() => onChange({ ...setting, roles: toggleIn(setting.roles, option.key) })} />
                ))}
              </div>
            </div>
          )}
          {definition.people && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Always notify</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {setting.user_ids.map((id) => {
                  const person = byId.get(id);
                  return (
                    <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-brand-olive-tint py-0.5 pl-0.5 pr-1 text-xs font-medium text-brand-brown">
                      <UserAvatar name={person?.name ?? "?"} url={person?.avatar} size="h-6 w-6 text-[10px]" />
                      {person?.name ?? "Former staff"}
                      <button
                        type="button"
                        onClick={() => onChange({ ...setting, user_ids: setting.user_ids.filter((value) => value !== id) })}
                        aria-label={`Remove ${person?.name ?? "person"}`}
                        className="rounded-full px-1 text-brand-brown/70 hover:bg-white/60 hover:text-brand-brown"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
                <select
                  value={adding}
                  onChange={(event) => {
                    const id = event.target.value;
                    setAdding("");
                    if (id && !setting.user_ids.includes(id)) onChange({ ...setting, user_ids: [...setting.user_ids, id] });
                  }}
                  className="h-8 rounded-full border border-dashed border-slate-300 bg-white px-3 text-xs text-slate-600 focus:border-brand-olive focus:outline-none"
                  aria-label={`Add a person to ${definition.label}`}
                >
                  <option value="">+ Add person</option>
                  {staff
                    .filter((person) => !setting.user_ids.includes(person.id))
                    .map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                        {person.title ? ` (${person.title})` : ""}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}
          {nobody && <p className="text-xs font-medium text-amber-700">Nobody is selected, so nobody will get this notification.</p>}
          {definition.note && <p className="text-xs text-slate-400">{definition.note}</p>}
        </div>
      )}
    </div>
  );
}

/** Settings > Notification settings: which notifications are on and who gets them. Super Admins only. */
export default function NotificationSettingsPage() {
  const { isSuperAdmin, loading: roleLoading, userId } = useUserRole();
  const [settings, setSettings] = useState<Record<string, NotificationSetting>>({});
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let alive = true;
    void (async () => {
      const [settingsRes, usersRes] = await Promise.all([
        supabaseClient.from("notification_settings").select("key, enabled, roles, audiences, user_ids"),
        supabaseClient.from("users").select("id, full_name, email, avatar_url, job_title, is_active").order("full_name"),
      ]);
      if (!alive) return;
      if (settingsRes.error) setError(settingsRes.error.message);
      const map: Record<string, NotificationSetting> = {};
      ((settingsRes.data ?? []) as (NotificationSetting & { key: string })[]).forEach((row) => {
        map[row.key] = { enabled: row.enabled !== false, roles: row.roles ?? [], audiences: row.audiences ?? [], user_ids: row.user_ids ?? [] };
      });
      setSettings(map);
      setStaff(
        ((usersRes.data ?? []) as { id: string; full_name: string | null; email: string | null; avatar_url: string | null; job_title: string | null; is_active: boolean | null }[])
          .filter((user) => user.is_active !== false)
          .map((user) => ({ id: user.id, name: user.full_name || user.email || "Unnamed", avatar: user.avatar_url, title: user.job_title })),
      );
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [isSuperAdmin]);

  const groups = useMemo(() => {
    const result: { name: string; items: NotificationDefinition[] }[] = [];
    NOTIFICATION_DEFINITIONS.forEach((definition) => {
      const group = result.find((item) => item.name === definition.group);
      if (group) group.items.push(definition);
      else result.push({ name: definition.group, items: [definition] });
    });
    return result;
  }, []);

  function settingFor(definition: NotificationDefinition): NotificationSetting {
    return settings[definition.key] ?? { ...definition.defaults, user_ids: [] };
  }

  async function save(key: string, next: NotificationSetting) {
    const previous = settings[key];
    setSettings((current) => ({ ...current, [key]: next }));
    setSaving((current) => ({ ...current, [key]: true }));
    setError(null);
    const { error: saveError } = await supabaseClient
      .from("notification_settings")
      .upsert({ key, ...next, updated_by: userId, updated_at: new Date().toISOString() });
    setSaving((current) => ({ ...current, [key]: false }));
    if (saveError) {
      setSettings((current) => ({ ...current, [key]: previous }));
      setError(`Couldn't save: ${saveError.message}`);
    }
  }

  if (roleLoading) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;

  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <p className="font-semibold text-slate-900">Super Admins only</p>
        <p className="mt-1 text-sm text-slate-500">Ask a Super Admin to change who gets notifications.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Notification settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Choose which notifications go out and who gets them, for all staff. Changes save straight away. Tasks always notify the person they are assigned to; Team chat
          messages show on the chat button.
        </p>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.name} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-900">{group.name}</h2>
            {group.items.map((definition) => (
              <NotificationCard
                key={definition.key}
                definition={definition}
                setting={settingFor(definition)}
                staff={staff}
                saving={!!saving[definition.key]}
                onChange={(next) => void save(definition.key, next)}
              />
            ))}
          </section>
        ))
      )}
    </div>
  );
}
