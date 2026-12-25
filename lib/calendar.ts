import type { State, Rating } from './model';
export function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseDay(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export function lastSeven(key: string) {
  const end = parseDay(key);
  return Array.from({ length: 7 }, (_, i) =>
    dateKey(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6 + i, 12)),
  );
}
export function dayActivity(state: State, key: string) {
  const ratings: { id: string; skill: string; rating: Rating; note: string }[] = [];
  for (const session of state.sessions.filter((s) => s.date === key))
    for (const [id, r] of Object.entries(session.ratings))
      ratings.push({
        id: session.id + ':' + id,
        skill:
          session.snapshots?.find((i) => i.id === id)?.skill ||
          state.items.find((i) => i.id === id)?.skill ||
          'Deleted drill',
        ...r,
      });
  const notes = state.captures.filter(
    (c) => Number.isFinite(Date.parse(c.date)) && dateKey(new Date(c.date)) === key,
  );
  return { ratings, notes };
}
