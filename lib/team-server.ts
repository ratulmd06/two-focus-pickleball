import { env } from 'cloudflare:workers';
import { createTeam, applyShared, sharedView, type Team, type Actor } from './shared-model';
import { initial, type State } from './model';
export class AccessError extends Error {
  constructor(
    message: string,
    public status = 403,
  ) {
    super(message);
  }
}
export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
function identity(req: Request): Actor {
  const id = req.headers.get('oai-authenticated-user-id'),
    email = req.headers.get('oai-authenticated-user-email')?.toLowerCase();
  if (!id || !email) throw new AccessError('Sign in to access your drills.', 401);
  const configured = env.TRACKER_OWNER_EMAIL?.toLowerCase();
  if (!configured) throw new AccessError('Owner access is not configured yet.', 503);
  let name = req.headers.get('oai-authenticated-user-full-name') || email.split('@')[0];
  try {
    if (req.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8')
      name = decodeURIComponent(name);
  } catch {}
  return { id, email, name, isOwner: email === configured };
}
export async function personal(actor: Actor): Promise<State> {
  const row = await env
    .DB!.prepare('SELECT data FROM tracker WHERE owner=?')
    .bind(actor.id)
    .first<{ data: string }>();
  if (row) return JSON.parse(row.data);
  const s = initial();
  if (!actor.isOwner) {
    s.items = [];
    s.focus = [];
    s.reminders = [];
  }
  return s;
}
async function row() {
  return env
    .DB!.prepare("SELECT version,data FROM shared_team WHERE id='pair'")
    .first<{ version: number; data: string }>();
}
async function save(data: Team, version: number) {
  return env
    .DB!.prepare("UPDATE shared_team SET data=?,version=version+1 WHERE id='pair' AND version=?")
    .bind(JSON.stringify(data), version)
    .run();
}
// The copy and removal are one transaction. A unique receipt prevents removal
// unless the exact owner copy succeeded, including when requests race.
async function migrateReminders(team: Team, version: number) {
  const owner = team.owner_id;
  await env
    .DB!.prepare('INSERT OR IGNORE INTO tracker(owner,version,data) VALUES(?,0,?)')
    .bind(owner, JSON.stringify(initial()))
    .run();
  const saved = (await env
    .DB!.prepare('SELECT version,data FROM tracker WHERE owner=?')
    .bind(owner)
    .first<{ version: number; data: string }>())!;
  const state = JSON.parse(saved.data);
  // Shared is authoritative; the previous personal snapshot may contain deleted tips.
  state.reminders = (team.data.reminders || []).map(
    ({ id, section, text, created_at, updated_at }) => ({
      id,
      section,
      text,
      created_at,
      updated_at,
    }),
  );
  state.applied = [...new Set([...state.applied, ...team.applied])];
  const receipt = crypto.randomUUID();
  state.reminders_migration_id = receipt;
  const next = structuredClone(team);
  delete next.data.reminders;
  next.data.schema = 2;
  next.reminders_personal = true;
  const result = await env.DB!.batch([
    env
      .DB!.prepare(
        "UPDATE tracker SET data=?,version=version+1 WHERE owner=? AND version=? AND EXISTS(SELECT 1 FROM shared_team WHERE id='pair' AND version=?)",
      )
      .bind(JSON.stringify(state), owner, saved.version, version),
    env
      .DB!.prepare(
        "UPDATE shared_team SET data=?,version=version+1 WHERE id='pair' AND version=? AND EXISTS(SELECT 1 FROM tracker WHERE owner=? AND json_extract(data,'$.reminders_migration_id')=?)",
      )
      .bind(JSON.stringify(next), version, owner, receipt),
  ]);
  return result.every((r) => r.meta.changes === 1);
}
export async function access(req: Request): Promise<{ actor: Actor; team: Team; version: number }> {
  const actor = identity(req);
  let current = await row();
  if (!current) {
    if (!actor.isOwner) throw new AccessError('The owner needs to open the app before sharing it.');
    const team = createTeam(actor, await personal(actor));
    await env
      .DB!.prepare("INSERT OR IGNORE INTO shared_team(id,version,data) VALUES('pair',0,?)")
      .bind(JSON.stringify(team))
      .run();
    current = await row();
  }
  for (let retry = 0; retry < 12; retry++) {
    const team: Team = JSON.parse(current!.data);
    if (actor.isOwner) {
      if (team.owner_id !== actor.id) throw new AccessError('Use the original owner account.');
    } else if (
      !team.partner ||
      team.partner.email !== actor.email ||
      (team.partner.id && team.partner.id !== actor.id)
    )
      throw new AccessError(
        'You do not have partner access. Ask the owner to invite your sign-in email.',
      );
    if (!team.reminders_personal) {
      await migrateReminders(team, current!.version);
      current = await row();
      continue;
    }
    if (actor.isOwner || team.partner!.id) return { actor, team, version: current!.version };
    team.partner!.id = actor.id;
    team.names[actor.id] = team.partner!.name;
    const result = await save(team, current!.version);
    if (result.meta.changes) return { actor, team, version: current!.version + 1 };
    current = await row();
  }
  throw new AccessError('Access is being updated. Please try again.', 409);
}
export function checkOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin)
    throw new AccessError('Invalid request origin.');
}
export async function cleanLinks(req: Request) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const { team, version } = await access(req);
    let changed = false;
    const states = new Map<string, State | null>();
    for (const c of team.data.strategies) {
      if (!c.linked_skill_id || !c.linked_skill_owner_id) continue;
      if (!states.has(c.linked_skill_owner_id)) {
        const r = await env
          .DB!.prepare('SELECT data FROM tracker WHERE owner=?')
          .bind(c.linked_skill_owner_id)
          .first<{ data: string }>();
        states.set(c.linked_skill_owner_id, r ? JSON.parse(r.data) : null);
      }
      if (!states.get(c.linked_skill_owner_id)?.items.some((i) => i.id === c.linked_skill_id)) {
        c.linked_skill_id = null;
        c.linked_skill_owner_id = null;
        changed = true;
      }
    }
    if (!changed) return;
    if ((await save(team, version)).meta.changes) return;
  }
}
export async function sharedRead(req: Request, backup = false) {
  await cleanLinks(req);
  const { team, actor } = await access(req);
  const result = sharedView(team, actor);
  if (backup) result.data = team.data;
  return result;
}
export async function sharedWrite(req: Request, op: any) {
  checkOrigin(req);
  for (let attempt = 0; attempt < 8; attempt++) {
    const { actor, team, version } = await access(req);
    const next = applyShared(team, op, actor, new Date().toISOString(), await personal(actor));
    if (next === team) return sharedView(team, actor);
    // The same version must both authorize and commit a mutation; revocation defeats stale requests.
    if ((await save(next, version)).meta.changes) {
      await cleanLinks(req);
      return sharedRead(req);
    }
  }
  throw new AccessError('Another change is being saved. Please try again.', 409);
}
export function failure(e: unknown) {
  return json(
    { error: e instanceof Error ? e.message : 'Unable to save.' },
    e instanceof AccessError ? e.status : 400,
  );
}
