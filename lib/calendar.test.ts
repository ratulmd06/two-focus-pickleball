import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, apply } from './model.ts';
import { lastSeven, dayActivity, dateKey, parseDay } from './calendar.ts';
test('week crosses month, year and leap day without losing a day', () => {
  assert.deepEqual(lastSeven('2027-01-03'), [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]);
  assert.ok(lastSeven('2024-03-02').includes('2024-02-29'));
  assert.equal(dateKey(parseDay('2026-11-08')), '2026-11-08');
});
test('calendar counts partial ratings, preserves snapshots and reads capture dates without mutations', () => {
  let s = initial();
  s = apply(s, { id: 'note', type: 'capture', text: 'Reset', at: '2026-11-08T12:00:00Z' });
  s = apply(s, {
    id: 'rating',
    type: 'rate-focus',
    item: 'seed-1',
    rating: 'better',
    date: '2026-11-08',
    at: '2026-11-08T12:01:00Z',
  });
  s.items.find((i) => i.id === 'seed-1')!.skill = 'Renamed';
  const copy = JSON.stringify(s);
  const a = dayActivity(s, '2026-11-08');
  assert.equal(a.ratings[0].skill, 'Sample drill 1');
  assert.equal(a.notes.length, 1);
  assert.equal(a.ratings.length, 1);
  assert.equal(JSON.stringify(s), copy);
});
test('swapping focus preserves statuses, history and other slot', () => {
  const s = initial();
  const n = apply(s, {
    id: 'swap',
    type: 'focus',
    items: ['seed-3', 'seed-2'],
    at: '2026-11-08T12:00:00Z',
  });
  assert.deepEqual(n.items, s.items);
  assert.deepEqual(n.sessions, s.sessions);
  assert.deepEqual(n.focus, ['seed-3', 'seed-2']);
});
