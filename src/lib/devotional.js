// Shared rules for the daily devotional format and the active curriculum.
// Everything here works before the database has the newer columns (they are simply absent).

// "Discussion Together" questions, one per line.
export function discussionQuestions(day) {
  return String(day?.discussion_questions || '').split('\n').map(q => q.trim()).filter(Boolean);
}

// A day uses the current page layout once it has Discussion Together questions. Days without them
// (an archived week, or a day not converted yet) keep the original layout.
export const isCurrentFormat = day => discussionQuestions(day).length > 0;

export const understandingText = day => day?.understanding_brief || day?.understanding_text || '';
export const meaningText = day => day?.meaning_brief || day?.expanded_reflection || '';

// True when an answer was written before the day had Discussion Together questions, so it must be
// shown with the single original question it answered.
export function answeredOriginalQuestion(day, answer) {
  if (!isCurrentFormat(day) || !day.discussion_updated_at) return false;
  const when = answer?.submitted_at || answer?.created_at;
  return !!when && new Date(when) < new Date(day.discussion_updated_at);
}

export const activeWeeks = weeks => (weeks || []).filter(w => !w.archived_at);
