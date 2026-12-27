/** "16:55" or "16:55:00" → "4:55 PM". */
export function formatTime12(value: string | null | undefined) {
  const m = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!m) return value ?? "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}
