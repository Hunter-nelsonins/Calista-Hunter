// Calendar-week helpers. Dates are handled as plain "YYYY-MM-DD" calendar days.
const pad = n => String(n).padStart(2, '0');

// The date on the person's own calendar. (toISOString() would give the UTC date, which is already
// "tomorrow" during a US evening.)
export function localDateStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Monday of the week the person is in right now.
export function mondayOf(date = new Date()) {
  const today = localDateStr(date);
  return addDays(today, -((date.getDay() + 6) % 7));
}

// Which week a saved check-in belongs to. Some older check-ins were saved a day off (for example
// under Tuesday) because of the UTC problem above. They are grouped with the right week when shown;
// the stored rows are not changed.
export function weekKey(stored) {
  const dow = new Date(stored + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
  return addDays(stored, dow === 0 ? 1 : 1 - dow);
}
