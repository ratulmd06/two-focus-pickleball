import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import ts from 'typescript';

const mockEmail = (name) => [name, 'example.test'].join(String.fromCharCode(64));

async function server() {
  let failBatch = false;
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync('drizzle/0000_marvelous_wallop.sql', 'utf8'));
  sql.exec(readFileSync('drizzle/0001_fuzzy_brood.sql', 'utf8'));
  const DB = {
    prepare(query) {
      let values = [];
      return {
        bind(...v) {
          values = v;
          return this;
        },
        execute() {
          const r = sql.prepare(query).run(...values);
          return { meta: { changes: Number(r.changes) } };
        },
        async run() {
          return this.execute();
        },
        async first() {
          return sql.prepare(query).get(...values) || null;
        },
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map((s, i) => {
          if (failBatch && i === 1) throw Error('Simulated failure');
          return s.execute();
        });
        sql.exec('COMMIT');
        return results;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const context = vm.createContext({ Response, Request, URL, structuredClone, console, crypto });
  const env = new vm.SyntheticModule(
    ['env'],
    function () {
      this.setExport('env', { DB, TRACKER_OWNER_EMAIL: mockEmail('owner') });
    },
    { context },
  );
  const compile = (p) =>
    ts.transpileModule(readFileSync(p, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
  const modules = new Map();
  function get(p) {
    if (!modules.has(p))
      modules.set(p, new vm.SourceTextModule(compile(p), { context, identifier: p }));
    return modules.get(p);
  }
  const linker = (name, referencing) =>
    name === 'cloudflare:workers'
      ? env
      : get(path.normalize(path.join(path.dirname(referencing.identifier), name + '.ts')));
  const route = get('app/api/state/route.ts');
  await route.link(linker);
  await route.evaluate();
  const shared = get('app/api/shared/route.ts');
  await shared.link(linker);
  await shared.evaluate();
  let count = 0;
  const op = (data) => ({ id: 'integration-' + ++count, at: '2026-11-05T18:00:00Z', ...data });
  async function call(data, owner = 'test-owner', origin, endpoint = 'state') {
    const headers = { 'Content-Type': 'application/json' };
    if (owner) {
      headers['oai-authenticated-user-id'] = owner;
      headers['oai-authenticated-user-email'] =
        owner === 'test-owner' ? mockEmail('owner') : mockEmail(owner);
    }
    if (origin) headers.Origin = origin;
    const req = new Request('https://example.test/api/' + endpoint, {
      method: data ? 'POST' : 'GET',
      headers,
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const r = await (endpoint.startsWith('shared') ? shared : route).namespace[
      data ? 'POST' : 'GET'
    ](req);
    return { status: r.status, data: await r.json() };
  }
  const backup = get('lib/backup.ts');
  await backup.link(linker);
  await backup.evaluate();
  return {
    call,
    op,
    sql,
    readBackup: backup.namespace.readBackup,
    failMigration: () => {
      failBatch = true;
    },
    allowMigration: () => {
      failBatch = false;
    },
    shared: (data, owner = 'test-owner') => call(data, owner, undefined, 'shared'),
  };
}
test('real API handlers enforce auth, owner isolation, idempotency, concurrent cap, and restore', async () => {
  const { call, op } = await server();
  assert.equal((await call(undefined, null)).status, 401);
  const first = await call();
  assert.equal(first.status, 200);
  assert.equal(first.data.state.items.length, 9);
  const entry = op({ type: 'capture', text: 'Test reset' });
  assert.equal((await call(entry)).status, 200);
  assert.equal((await call(entry)).status, 200);
  assert.equal((await call()).data.state.captures.length, 1);
  assert.equal((await call(undefined, 'other-owner')).status, 403);
  assert.equal(
    (await call(op({ type: 'capture', text: 'no' }), 'test-owner', 'https://evil.test')).status,
    403,
  );
  assert.equal(
    (await call(op({ type: 'status', item: 'seed-5', status: 'critical' }))).status,
    400,
  );
  assert.equal((await call(op({ type: 'status', item: 'seed-4', status: 'later' }))).status, 200);
  const concurrent = await Promise.all(
    ['seed-5', 'seed-6'].map((item) => call(op({ type: 'status', item, status: 'critical' }))),
  );
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await call()).data.state.items.filter((i) => i.status === 'critical').length, 4);
  assert.equal((await call(op({ type: 'restore', snapshot: first.data.state }))).status, 200);
  assert.deepEqual((await call()).data.state.items, first.data.state.items);
  for (const item of ['seed-1', 'seed-2'])
    assert.equal(
      (await call(op({ type: 'rate', item, rating: 'better', date: '2026-11-05' }))).status,
      200,
    );
  const session = (await call()).data.state.sessions[0];
  assert.ok(session.completed_at);
  assert.equal(session.items.length, 2);
});
test('new review API persists routing, independent history and reminder collection', async () => {
  const { call, op, shared } = await server();
  const first = (await call()).data.state;
  const review = op({ type: 'rate-focus', item: 'seed-1', rating: 'worse', date: '2026-11-06' });
  assert.equal((await call(review)).status, 200);
  assert.equal((await call(review)).status, 200);
  let s = (await call()).data.state;
  assert.deepEqual(s.focus, ['seed-2']);
  assert.equal(s.items[0].status, 'later');
  assert.equal(s.items[0].created_at, first.items[0].created_at);
  assert.equal(s.sessions.length, 1);
  assert.equal(
    (await call(op({ type: 'rate-focus', item: 'seed-2', rating: 'same', date: '2026-11-07' })))
      .status,
    200,
  );
  s = (await call()).data.state;
  assert.equal(s.items[1].status, 'done');
  assert.deepEqual(s.focus, []);
  const reminder = op({ type: 'reminder-add', section: 'Drives', text: 'Recover after the shot' });
  assert.equal((await call(reminder)).status, 200);
  assert.equal((await call(reminder)).status, 200);
  s = (await call()).data.state;
  assert.equal(s.reminders.length, 1);
  assert.equal((await shared()).data.data.reminders, undefined);
  assert.equal((await call(undefined, 'other-owner')).status, 403);
  assert.equal((await call(op({ type: 'restore', snapshot: s }))).status, 200);
  assert.deepEqual((await call()).data.state.reminders, s.reminders);
});

test('two people share plans but cannot read each other’s drills; only owner manages access', async () => {
  const { call, shared, op } = await server();
  await call();
  assert.equal((await shared(undefined, 'partner')).status, 403);
  assert.equal(
    (await shared(op({ type: 'partner-set', email: mockEmail('partner'), name: 'Pat' }))).status,
    200,
  );
  let partner = await call(undefined, 'partner');
  assert.equal(partner.status, 200);
  assert.deepEqual(partner.data.state.items, []);
  assert.deepEqual(partner.data.state.focus, []);
  const privateNote = op({ type: 'capture', text: 'Partner private weakness' });
  await call(privateNote, 'partner');
  assert.equal(
    (await call()).data.state.items.some((i) => i.skill === privateNote.text),
    false,
  );
  assert.equal(
    (
      await shared(
        op({ type: 'partner-set', email: mockEmail('outsider'), name: 'Other' }),
        'partner',
      )
    ).status,
    400,
  );
  assert.equal((await shared(undefined, 'outsider')).status, 403);
  const strategy = op({
    type: 'strategy-save',
    situation: 'Third Shot',
    trigger: 'They stay back',
    play: 'Drop short',
    why: 'Make them move',
    linked_skill_id: 'seed-1',
    created_by: 'forged',
  });
  assert.equal((await shared(strategy)).status, 200);
  await shared(strategy);
  const ownerCard = (await shared()).data.data.strategies[0];
  assert.equal(ownerCard.created_by, 'test-owner');
  assert.ok(ownerCard.created_at);
  assert.equal(ownerCard.linked_skill_id, 'seed-1');
  assert.equal((await shared()).data.data.strategies.length, 1);
  const partnerCard = (await shared(undefined, 'partner')).data.data.strategies[0];
  assert.equal(partnerCard.foreign_link, true);
  assert.equal(partnerCard.linked_skill_id, null);
  assert.equal(JSON.stringify(partnerCard).includes('Sample drill 1'), false);
  const edit = op({
    ...strategy,
    id: undefined,
    type: 'strategy-save',
    strategy: strategy.id,
    trigger: 'Partner changed trigger',
    linked_skill_id: undefined,
  });
  edit.id = 'partner-edit';
  assert.equal((await shared(edit, 'partner')).status, 200);
  const after = (await shared()).data.data.strategies[0];
  assert.equal(after.updated_by, 'partner');
  assert.equal(after.created_at, ownerCard.created_at);
  assert.equal(after.linked_skill_id, 'seed-1');
  await shared(
    op({
      type: 'strategy-save',
      strategy: strategy.id,
      situation: 'Third Shot',
      trigger: 'Last save wins',
      play: 'Go short',
      why: '',
    }),
  );
  assert.equal(
    (await shared(undefined, 'partner')).data.data.strategies[0].trigger,
    'Last save wins',
  );
  await call(op({ type: 'delete', item: 'seed-1' }));
  const unlinked = (await shared()).data.data.strategies[0];
  assert.equal(unlinked.linked_skill_id, null);
  assert.equal(unlinked.trigger, 'Last save wins');
  await shared(op({ type: 'partner-remove' }));
  assert.equal((await shared(undefined, 'partner')).status, 403);
  assert.equal((await call(undefined, 'partner')).status, 403);
  assert.equal(
    (await shared(op({ type: 'strategy-delete', strategy: strategy.id }), 'partner')).status,
    403,
  );
  assert.equal((await call(op({ type: 'capture', text: 'Denied' }), 'partner')).status, 403);
  assert.equal((await shared()).data.data.strategies.length, 1);
});
test('migration preserves private records and reminder dates, runs once, and deduplicates old queued writes', async () => {
  const { call, shared, op, sql } = await server();
  const s = (await call()).data.state;
  const reminder = {
    id: 'old-reminder',
    section: 'Dinking',
    text: 'Synthetic reminder text',
    created_at: '2026-01-01T12:00:00Z',
    updated_at: '2026-02-01T12:00:00Z',
  };
  s.reminders = [reminder];
  s.applied.push(reminder.id);
  s.items[0].cue = 'My exact cue';
  s.items[4].created_at = null;
  sql.prepare('UPDATE tracker SET data=? WHERE owner=?').run(JSON.stringify(s), 'test-owner');
  sql.exec('DELETE FROM shared_team');
  const returned = (await call()).data.state;
  for (const key of ['items', 'focus', 'sessions', 'captures', 'applied'])
    assert.deepEqual(returned[key], s[key]);
  let migrated = (await call()).data.state.reminders[0];
  assert.deepEqual(migrated, reminder);
  assert.equal((await shared()).data.data.reminders, undefined);
  await call({
    ...op({ type: 'reminder-add', section: 'Dinking', text: reminder.text }),
    id: reminder.id,
  });
  assert.equal((await call()).data.state.reminders.length, 1);
  await call(op({ type: 'reminder-delete', reminder: reminder.id }));
  await call();
  assert.deepEqual((await call()).data.state.reminders, []);
  const preserved = JSON.parse(
    sql.prepare('SELECT data FROM tracker WHERE owner=?').get('test-owner').data,
  );
  assert.deepEqual(preserved.reminders, []);
});
test('required fields, unlimited working cards, statuses, both note lists, reminders, and export/restore', async () => {
  const { call, shared, op } = await server();
  await call();
  await shared(op({ type: 'partner-set', email: mockEmail('partner'), name: 'Pat' }));
  await call(undefined, 'partner');
  const base = {
    type: 'strategy-save',
    situation: 'Serve & Return',
    trigger: 'Short serve',
    play: 'Return deep',
    why: '',
  };
  assert.equal((await shared(op({ ...base, trigger: '' }))).status, 400);
  assert.equal((await shared(op({ ...base, play: '  ' }))).status, 400);
  const ids = [];
  for (let n = 0; n < 7; n++) {
    const x = op(base);
    ids.push(x.id);
    assert.equal((await shared(x)).status, 200);
    await shared(op({ type: 'strategy-status', strategy: x.id, status: 'working' }));
  }
  assert.equal(
    (await shared()).data.data.strategies.filter((c) => c.status === 'working').length,
    7,
  );
  await shared(op({ type: 'strategy-status', strategy: ids[0], status: 'retired' }), 'partner');
  assert.equal((await shared()).data.data.strategies[0].status, 'retired');
  await shared(op({ type: 'strategy-status', strategy: ids[0], status: 'testing' }));
  assert.equal((await shared()).data.data.strategies[0].status, 'testing');
  for (const collection of ['opponent_notes', 'partnership_notes']) {
    const note = op({ type: 'note-save', collection, text: 'Original' });
    await shared(note, 'partner');
    await shared(op({ type: 'note-save', collection, note: note.id, text: 'Edited' }));
    const item = (await shared()).data.data[collection][0];
    assert.equal(item.created_by, 'partner');
    assert.equal(item.updated_by, 'test-owner');
    assert.equal(item.text, 'Edited');
    await shared(op({ type: 'note-delete', collection, note: note.id }), 'partner');
    assert.equal((await shared()).data.data[collection].length, 0);
  }
  const reminder = op({ type: 'reminder-add', section: 'Drives', text: 'Recover' });
  await call(reminder, 'partner');
  await call(
    op({
      type: 'reminder-edit',
      reminder: reminder.id,
      section: 'Drives',
      text: 'Recover position',
    }),
    'partner',
  );
  assert.equal((await call(undefined, 'partner')).data.state.reminders[0].text, 'Recover position');
  assert.deepEqual((await call()).data.state.reminders, []);
  assert.equal((await shared(undefined, 'partner')).data.data.reminders, undefined);
  const backup = await call(undefined, 'partner', undefined, 'shared?backup=1');
  assert.equal(backup.status, 200);
  assert.equal('items' in backup.data, false);
  assert.equal(backup.data.data.strategies.length, 7);
  await shared(op({ type: 'strategy-delete', strategy: ids[0] }));
  await shared(op({ type: 'shared-restore', data: backup.data.data }), 'partner');
  assert.equal((await shared()).data.data.strategies.length, 7);
  assert.equal((await shared(undefined, 'partner')).status, 200);
});

test('shared-to-personal migration is atomic, owner-only, current, and idempotent under concurrent access', async () => {
  const { call, shared, op, sql, failMigration, allowMigration } = await server();
  await call();
  await shared(op({ type: 'partner-set', email: mockEmail('partner'), name: 'Pat' }));
  await call(undefined, 'partner');
  const strategy = op({
    type: 'strategy-save',
    situation: 'Third Shot',
    trigger: 'They stay back',
    play: 'Drop',
    why: '',
  });
  await shared(strategy);
  const original = JSON.parse(
    sql.prepare("SELECT data FROM tracker WHERE owner='test-owner'").get().data,
  );
  original.reminders = [
    {
      id: 'obsolete',
      section: 'Drives',
      text: 'Deleted before this update',
      created_at: '2026-01-01T12:00:00Z',
      updated_at: '2026-01-01T12:00:00Z',
    },
  ];
  sql.prepare("UPDATE tracker SET data=? WHERE owner='test-owner'").run(JSON.stringify(original));
  const team = JSON.parse(sql.prepare("SELECT data FROM shared_team WHERE id='pair'").get().data);
  delete team.reminders_personal;
  team.data.schema = 1;
  const tip = {
    id: 'current-tip',
    section: 'Dinking',
    text: 'Latest shared reminder',
    created_at: '2026-01-02T12:00:00Z',
    updated_at: '2026-11-07T12:00:00Z',
    created_by: 'partner',
    updated_by: 'test-owner',
  };
  team.data.reminders = [tip];
  team.applied.push(tip.id);
  sql.prepare("UPDATE shared_team SET data=? WHERE id='pair'").run(JSON.stringify(team));
  failMigration();
  assert.equal((await call()).status, 400);
  assert.deepEqual(
    JSON.parse(sql.prepare("SELECT data FROM tracker WHERE owner='test-owner'").get().data),
    original,
  );
  assert.deepEqual(
    JSON.parse(sql.prepare("SELECT data FROM shared_team WHERE id='pair'").get().data).data
      .reminders,
    [tip],
  );
  allowMigration();
  const results = await Promise.all([
    call(),
    call(undefined, 'partner'),
    shared(undefined, 'partner'),
  ]);
  assert.ok(results.every((r) => r.status === 200));
  const owner = (await call()).data.state;
  assert.equal(owner.reminders.length, 1);
  for (const key of ['id', 'section', 'text', 'created_at', 'updated_at'])
    assert.equal(owner.reminders[0][key], tip[key]);
  for (const key of ['items', 'focus', 'sessions', 'captures'])
    assert.deepEqual(owner[key], original[key]);
  assert.deepEqual((await call(undefined, 'partner')).data.state.reminders, []);
  const view = (await shared(undefined, 'partner')).data;
  assert.equal(view.data.reminders, undefined);
  assert.equal(view.data.strategies[0].id, strategy.id);
  assert.equal(JSON.stringify(view).includes(tip.text), false);
  assert.equal(
    (
      await shared(
        op({ type: 'reminder-add', section: 'Drives', text: 'Old client write' }),
        'partner',
      )
    ).status,
    400,
  );
  assert.equal((await shared(op({ type: 'shared-restore', data: team.data }))).status, 200);
  assert.equal((await shared()).data.data.reminders, undefined);
  assert.deepEqual((await call()).data.state.reminders, owner.reminders);
  await call(op({ type: 'reminder-delete', reminder: tip.id }));
  await call();
  assert.deepEqual((await call()).data.state.reminders, []);
});
test('old and new backup formats restore personal reminders without publishing them', async () => {
  const { call, shared, readBackup, op } = await server();
  const state = (await call()).data.state;
  const tip = {
    id: 'backup-tip',
    section: 'Mid-Court',
    text: 'A private tip',
    created_at: '2026-02-01T12:00:00Z',
    updated_at: '2026-02-01T12:00:00Z',
  };
  const sharedData = (await shared()).data.data;
  const old = {
    schema: 2,
    owner: 'test-owner',
    state,
    queue: [],
    shared: { ...sharedData, schema: 1, reminders: [tip] },
  };
  const restored = readBackup(old, 'test-owner', true);
  assert.deepEqual(restored.personal.reminders, [tip]);
  assert.equal(restored.shared.reminders, undefined);
  const partnerImport = readBackup({ ...old, owner: 'partner' }, 'partner', false);
  assert.deepEqual(partnerImport.personal.reminders, []);
  const modern = {
    schema: 3,
    owner: 'test-owner',
    state: { ...state, reminders: [tip] },
    shared: sharedData,
    queue: [],
  };
  const newRestore = readBackup(modern, 'test-owner', true);
  assert.deepEqual(newRestore.personal.reminders, [tip]);
  assert.equal(newRestore.shared.schema, 2);
  assert.throws(() => readBackup(modern, 'partner', false), /another account/);
  await call(op({ type: 'restore', snapshot: newRestore.personal }));
  await shared(op({ type: 'shared-restore', data: newRestore.shared }));
  assert.deepEqual((await call()).data.state.reminders, [tip]);
  assert.equal((await shared()).data.data.reminders, undefined);
});
