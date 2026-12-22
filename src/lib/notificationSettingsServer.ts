import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notificationDefinition, type NotificationSetting } from "@/lib/notificationSettings";

/** Server-only: the saved setting for a notification, or its default (Settings > Notification settings). */
export async function getNotificationSetting(key: string): Promise<NotificationSetting> {
  const definition = notificationDefinition(key);
  const { data } = await supabaseAdmin.from("notification_settings").select("enabled, roles, audiences, user_ids").eq("key", key).maybeSingle();
  if (data) {
    return {
      enabled: data.enabled !== false,
      roles: (data.roles as string[] | null) ?? [],
      audiences: (data.audiences as string[] | null) ?? [],
      user_ids: (data.user_ids as string[] | null) ?? [],
    };
  }
  // Not saved yet: the default, with default people matched by full name.
  let userIds: string[] = [];
  const names = definition?.defaultPeopleNames ?? [];
  if (names.length) {
    const { data: people } = await supabaseAdmin.from("users").select("id, full_name").in("full_name", names);
    userIds = (people ?? []).map((person) => person.id as string);
  }
  return {
    enabled: definition?.defaults.enabled ?? true,
    roles: definition?.defaults.roles ?? [],
    audiences: definition?.defaults.audiences ?? [],
    user_ids: userIds,
  };
}

/** Active staff only (deactivated people don't get notifications). */
export async function onlyActive(userIds: (string | null | undefined)[]) {
  const ids = Array.from(new Set(userIds.filter((id): id is string => !!id)));
  if (!ids.length) return [];
  const { data } = await supabaseAdmin.from("users").select("id, is_active").in("id", ids);
  return (data ?? []).filter((row) => row.is_active !== false).map((row) => row.id as string);
}
