// Where the two of you are in the curriculum. This follows what you have actually done, not the calendar,
// so passing a week's scheduled date never skips you ahead. Nothing here writes to the database.
//
//   - Your place is the furthest day (in curriculum order) with an answer, photo or shared memory.
//   - Once you have BOTH submitted answers for that day, your place moves to the next day.
//   - With nothing done yet, you start at the first day.
import { activeWeeks } from './devotional.js';

export function findPlace(weeks, days, answers = [], albumPhotos = []) {
  const ordered = activeWeeks(weeks)
    .slice()
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .flatMap(week => days
      .filter(d => d.devotional_id === week.id)
      .sort((a, b) => a.day_number - b.day_number)
      .map(day => ({ week, day })));
  if (!ordered.length) return null;

  const withAnswer = new Set(answers.map(a => a.day_id));
  const withPhoto = new Set(albumPhotos.filter(p => !p.removed_at).map(p => p.day_id));
  const touched = ({ day }) => !!(day.photo_url || day.shared_memory || withAnswer.has(day.id) || withPhoto.has(day.id));
  // The database only returns the other person's answer once both have submitted.
  const finished = ({ day }) =>
    new Set(answers.filter(a => a.day_id === day.id && a.status === 'submitted').map(a => a.user_id)).size >= 2;

  let last = -1;
  ordered.forEach((entry, i) => { if (touched(entry)) last = i; });
  let index = Math.max(last, 0);
  if (last >= 0 && finished(ordered[last]) && last + 1 < ordered.length) index = last + 1;
  const { week, day } = ordered[index];
  return { week, dayNumber: day.day_number, started: last >= 0 };
}

// The place inside one particular week (used on that week's overview page).
export function findPlaceInWeek(week, days, answers, albumPhotos) {
  return findPlace([{ ...week, archived_at: null }], days, answers, albumPhotos);
}

// Reads what is needed to work out the place. The answers and album tables may not exist yet;
// they then simply count as empty. Returns null if the days themselves could not be read.
export async function loadProgressData(supabase) {
  const [daysRes, answersRes, albumRes] = await Promise.all([
    supabase.from('devotional_days').select('id, devotional_id, day_number, photo_url, shared_memory'),
    supabase.from('devotional_answers').select('day_id, user_id, status'),
    supabase.from('devotional_day_photos').select('day_id, removed_at').is('removed_at', null),
  ]);
  if (daysRes.error) {
    // Before the newer columns exist, ask for the basics only.
    const basic = await supabase.from('devotional_days').select('*');
    if (basic.error) return null;
    return { days: basic.data || [], answers: answersRes.data || [], albumPhotos: albumRes.data || [] };
  }
  return { days: daysRes.data || [], answers: answersRes.data || [], albumPhotos: albumRes.data || [] };
}
