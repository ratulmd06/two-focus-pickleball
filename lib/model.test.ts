import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, apply, improved, validateSnapshot, reminderSections } from './model.ts';
let n = 0;
const op = (data: any) => ({ id: 'test-' + ++n, at: '2026-11-05T18:00:00.000Z', ...data });
test('seeds preserve all nine skills, cues, cap and blank cues', () => {
  const s = initial();
  assert.equal(s.items.length, 9);
  assert.equal(s.items.filter((i) => i.status === 'critical').length, 4);
  assert.equal(s.items[6].cue, '');
  assert.equal(s.focus.length, 2);
});
test('repeated capture increments once per operation and keeps cue/status', () => {
  let s = initial();
  const a = op({ type: 'capture', text: '  SAMPLE   DRILL 1 ' });
  s = apply(s, a);
  s = apply(s, a);
  assert.equal(s.items[0].times_logged, 1);
  assert.equal(s.items[0].status, 'critical');
  assert.equal(s.items[0].cue, 'Sample cue 1');
  assert.equal(s.captures.length, 1);
});
test('cap rejects fifth, promotion works after making room', () => {
  let s = initial();
  assert.throws(
    () => apply(s, op({ type: 'status', item: 'seed-5', status: 'critical' })),
    /Work On Now is full/,
  );
  s = apply(s, op({ type: 'status', item: 'seed-1', status: 'later' }));
  s = apply(s, op({ type: 'status', item: 'seed-5', status: 'critical' }));
  assert.equal(s.items.filter((i) => i.status === 'critical').length, 4);
});
test('focus allows empty or partial selection and keeps the existing two-slot cap', () => {
  for (const items of [
    ['seed-1', 'seed-1'],
    ['seed-1', 'seed-2', 'seed-3'],
    ['seed-1', 'seed-5'],
  ])
    assert.throws(() => apply(initial(), op({ type: 'focus', items })));
});
test('ratings correct in place, complete only after two and preserve daily pair', () => {
  let s = initial();
  s = apply(s, op({ type: 'rate', item: 'seed-1', rating: 'same', date: '2026-11-05' }));
  assert.equal(s.sessions[0].completed_at, null);
  s = apply(s, op({ type: 'rate', item: 'seed-1', rating: 'better', date: '2026-11-05' }));
  s = apply(s, op({ type: 'focus', items: ['seed-3', 'seed-4'] }));
  assert.deepEqual(s.sessions[0].items, ['seed-1', 'seed-2']);
  s = apply(s, op({ type: 'rate', item: 'seed-2', rating: 'same', date: '2026-11-05' }));
  assert.ok(s.sessions[0].completed_at);
  assert.equal(s.sessions.length, 1);
  assert.equal(s.sessions[0].ratings['seed-1'].rating, 'better');
});
test('two completed better sessions prompt done; same breaks streak', () => {
  let s = initial();
  for (const date of ['2026-11-05', '2026-11-06'])
    for (const item of s.focus) s = apply(s, op({ type: 'rate', item, rating: 'better', date }));
  assert.equal(improved(s, 'seed-1'), true);
  for (const item of s.focus)
    s = apply(s, op({ type: 'rate', item, rating: 'same', date: '2026-11-07' }));
  assert.equal(improved(s, 'seed-1'), false);
});
test('delete removes focus reference but retains ratings', () => {
  let s = apply(
    initial(),
    op({ type: 'rate', item: 'seed-1', rating: 'better', date: '2026-11-05' }),
  );
  s = apply(s, op({ type: 'delete', item: 'seed-1' }));
  assert.equal(
    s.items.some((i) => i.id === 'seed-1'),
    false,
  );
  assert.ok(s.sessions[0].ratings['seed-1']);
});
test('JSON export and restore round-trip, invalid cap rejected', () => {
  const original = initial();
  const restored = apply(
    initial(),
    op({ type: 'restore', snapshot: JSON.parse(JSON.stringify(original)) }),
  );
  assert.deepEqual(restored.items, original.items);
  const invalid = initial();
  invalid.items[4].status = 'critical';
  assert.throws(
    () => apply(initial(), op({ type: 'restore', snapshot: invalid })),
    /valid Two Focus/,
  );
});

test('new ratings route each item and preserve original dates, cues and other focus', () => {
  for (const rating of ['better', 'same', 'worse']) {
    let s = initial();
    const original = structuredClone(s.items[0]);
    const action = op({ type: 'rate-focus', item: 'seed-1', rating, date: '2026-11-06' });
    s = apply(s, action);
    s = apply(s, action);
    assert.equal(s.items[0].status, rating === 'worse' ? 'later' : 'done');
    assert.equal(s.items[0].created_at, original.created_at);
    assert.equal(s.items[0].cue, original.cue);
    assert.deepEqual(s.focus, ['seed-2']);
    assert.equal(s.sessions.length, 1);
    assert.equal(s.sessions[0].ratings['seed-1'].rating, rating);
    assert.ok(s.sessions[0].completed_at);
    validateSnapshot(s);
  }
});
test('focus is independent of dates and can be removed, swapped or refilled', () => {
  let s = initial();
  s = apply(s, op({ type: 'focus', items: ['seed-1'], at: '2026-11-05T23:59:00Z' }));
  s = apply(s, op({ type: 'capture', text: 'A later note', at: '2026-11-07T12:00:00Z' }));
  assert.deepEqual(s.focus, ['seed-1']);
  s = apply(s, op({ type: 'focus', items: [] }));
  assert.deepEqual(s.focus, []);
  s = apply(s, op({ type: 'focus', items: ['seed-3', 'seed-4'] }));
  assert.deepEqual(s.focus, ['seed-3', 'seed-4']);
});
test('same drill can be reviewed again on the same date without overwriting history', () => {
  let s = initial();
  s = apply(s, op({ type: 'rate-focus', item: 'seed-1', rating: 'worse', date: '2026-11-05' }));
  s = apply(s, op({ type: 'status', item: 'seed-1', status: 'critical' }));
  s = apply(s, op({ type: 'focus', items: ['seed-1', 'seed-2'] }));
  s = apply(s, op({ type: 'rate-focus', item: 'seed-1', rating: 'better', date: '2026-11-05' }));
  assert.equal(s.sessions.length, 2);
  assert.equal(s.sessions[0].ratings['seed-1'].rating, 'worse');
  assert.equal(s.sessions[1].ratings['seed-1'].rating, 'better');
});
test('old data and history survive an additive reminders collection', () => {
  let old = apply(
    initial(),
    op({
      type: 'rate',
      item: 'seed-1',
      rating: 'better',
      date: '2026-11-05',
      note: 'Original note',
    }),
  );
  delete old.reminders;
  delete old.items[4].created_at;
  const original = structuredClone(old);
  validateSnapshot(old);
  const s = apply(
    old,
    op({ type: 'reminder-add', section: 'Dinking', text: 'Synthetic reminder text' }),
  );
  assert.deepEqual(s.items, original.items);
  assert.deepEqual(s.sessions, original.sessions);
  assert.deepEqual(s.focus, original.focus);
  assert.equal(s.reminders?.length, 1);
  validateSnapshot(s);
});
test('all five reminder sections support create edit delete without losing dates', () => {
  let s = initial();
  for (const section of reminderSections)
    s = apply(s, op({ type: 'reminder-add', section, text: 'Remember this' }));
  assert.equal(s.reminders?.length, 5);
  const first = s.reminders![0];
  s = apply(
    s,
    op({
      type: 'reminder-edit',
      reminder: first.id,
      section: first.section,
      text: 'Updated tip',
      at: '2026-11-07T12:00:00Z',
    }),
  );
  assert.equal(s.reminders![0].created_at, first.created_at);
  assert.equal(s.reminders![0].text, 'Updated tip');
  validateSnapshot(s);
  const restored = apply(initial(), op({ type: 'restore', snapshot: s }));
  assert.deepEqual(restored.reminders, s.reminders);
  s = apply(s, op({ type: 'reminder-delete', reminder: first.id }));
  assert.equal(s.reminders?.length, 4);
});
test('editing a history note cannot move a drill or change focus', () => {
  let s = apply(
    initial(),
    op({ type: 'rate-focus', item: 'seed-1', rating: 'better', date: '2026-11-05' }),
  );
  const before = structuredClone(s);
  s = apply(
    s,
    op({
      type: 'history-note',
      session: s.sessions[0].id,
      item: 'seed-1',
      note: 'More controlled',
    }),
  );
  assert.deepEqual(s.items, before.items);
  assert.deepEqual(s.focus, before.focus);
  assert.equal(s.sessions[0].ratings['seed-1'].note, 'More controlled');
});
