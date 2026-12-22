/** Leave days between two YYYY-MM-DD dates (inclusive), skipping Saturdays, Sundays and public holidays. */
export function countWorkingDays(startDate: string, endDate: string, publicHolidays: Iterable<string> = []) {
  const holidays = new Set(publicHolidays);
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  let days = 0;
  while (cursor <= end) {
    const day = cursor.getUTCDay();
    const key = cursor.toISOString().slice(0, 10);
    if (day !== 0 && day !== 6 && !holidays.has(key)) days += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
