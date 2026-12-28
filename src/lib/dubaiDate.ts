/** A date as YYYY-MM-DD in Dubai time (statements: due today counts as due). */
export function dubaiDate(at: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
