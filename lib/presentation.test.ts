import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial } from './model.ts';
import { oldestFirst, addedDate, statusLabels, ratingLabels } from './presentation.ts';
test('Later sorts missing dates first, then oldest, without mutating another list', () => {
  const items = initial().items.slice(0, 4);
  items[0].created_at = '2026-11-05T12:00:00Z';
  items[1].created_at = null;
  items[2].created_at = '2026-09-03T12:00:00Z';
  delete items[3].created_at;
  const order = items.map((i) => i.id);
  assert.deepEqual(
    oldestFirst(items).map((i) => i.id),
    [items[1].id, items[3].id, items[2].id, items[0].id],
  );
  assert.deepEqual(
    items.map((i) => i.id),
    order,
  );
  assert.equal(addedDate(undefined), 'Added: date unknown');
  assert.match(addedDate(items[0].created_at), /Added Nov 5/);
});
test('storage status and rating values retain their plain-language display mappings', () => {
  assert.equal(statusLabels.critical, 'Work On Now');
  assert.equal(statusLabels.later, 'Work On Later');
  assert.equal(ratingLabels.worse, 'Needs More Work');
});
