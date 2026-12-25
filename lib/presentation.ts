import type { Item, Status, Rating, ReminderSection } from './model';
export const statusLabels: Record<Status, string> = {
  inbox: 'New Notes',
  critical: 'Work On Now',
  later: 'Work On Later',
  done: 'Done',
};
export const statusHelp: Record<Status, string> = {
  inbox: 'Notes you added. Choose what to work on now or save for later.',
  critical: 'Your current priorities. Choose up to two for Current Focus.',
  later: 'Things to practice after the ones above. Oldest notes appear first.',
  done: 'Drills you finished reviewing. Move one back whenever you want.',
};
export const ratingLabels: Record<Rating, string> = {
  better: 'Better',
  same: 'Same',
  worse: 'Needs More Work',
};
export const reminderHelp: Record<ReminderSection, string> = {
  Dinking: 'Small reminders for patient, controlled play at the kitchen.',
  'High Net Activity': 'What to remember during quick exchanges at the net.',
  'Mid-Court': 'Things to keep in mind while moving through the middle of the court.',
  Drives: 'Simple reminders for your faster, attacking shots.',
  'Dropping / Resets': 'What to remember when slowing the ball and regaining control.',
};
export function addedDate(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Added: date unknown';
  return (
    'Added ' +
    new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  );
}
export function oldestFirst(items: Item[]) {
  const age = (i: Item) =>
    i.created_at && Number.isFinite(Date.parse(i.created_at))
      ? Date.parse(i.created_at)
      : Number.NEGATIVE_INFINITY;
  return [...items].sort((a, b) => {
    const x = age(a),
      y = age(b);
    return x === y ? 0 : x < y ? -1 : 1;
  });
}
