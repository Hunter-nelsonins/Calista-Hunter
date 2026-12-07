// "Active Prayers" on the homepage. The weekly check-in is the only source: for each person it is the
// prayer request in their check-in for the LATEST week they have answered. If that one is blank, nothing
// older is shown. Older requests stay in the check-in history.
import { weekKey } from './week.js';

export function latestCheckin(checkins, userId) {
  return (checkins || [])
    .filter(c => c.submitted_by === userId)
    // latest week first; if a week has two rows, the newer one (the one the check-in page shows and edits)
    .sort((a, b) => weekKey(b.week_start).localeCompare(weekKey(a.week_start))
      || String(b.created_at).localeCompare(String(a.created_at)))[0] || null;
}

// One entry per person: { person, week (Monday or null), request (text or '') }.
export function activePrayerRequests(checkins, people) {
  return (people || [])
    .slice()
    .sort((a, b) => String(a.display_name).localeCompare(String(b.display_name)))
    .map(person => {
      const latest = latestCheckin(checkins, person.id);
      return { person, week: latest ? weekKey(latest.week_start) : null, request: String(latest?.prayer_needs || '').trim() };
    });
}
