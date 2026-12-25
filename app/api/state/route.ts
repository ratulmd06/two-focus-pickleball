import { env } from 'cloudflare:workers';
import { apply, type State } from '../../../lib/model';
import {
  access,
  personal,
  checkOrigin,
  cleanLinks,
  json,
  failure,
  AccessError,
} from '../../../lib/team-server';
export const dynamic = 'force-dynamic';
async function read(actor: Awaited<ReturnType<typeof access>>['actor']) {
  await env
    .DB!.prepare('INSERT OR IGNORE INTO tracker(owner,version,data) VALUES(?,0,?)')
    .bind(actor.id, JSON.stringify(await personal(actor)))
    .run();
  return (await env
    .DB!.prepare('SELECT version,data FROM tracker WHERE owner=?')
    .bind(actor.id)
    .first<{ version: number; data: string }>())!;
}
const visible = (data: State) => data;
export async function GET(req: Request) {
  try {
    const { actor } = await access(req);
    const r = await read(actor);
    return json({
      owner: actor.id,
      isOwner: actor.isOwner,
      version: r.version,
      state: visible(JSON.parse(r.data)),
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const text = await req.text();
    if (text.length > 2000000) throw new AccessError('Change too large.', 413);
    const op = JSON.parse(text);
    for (let n = 0; n < 8; n++) {
      const { actor, version: teamVersion } = await access(req);
      const row = await read(actor);
      const before = JSON.parse(row.data);
      const after = apply(before, op);
      if (after === before)
        return json({ owner: actor.id, state: visible(before), version: row.version });
      const result = await env
        .DB!.prepare(
          "UPDATE tracker SET data=?,version=version+1 WHERE owner=? AND version=? AND EXISTS(SELECT 1 FROM shared_team WHERE id='pair' AND version=?)",
        )
        .bind(JSON.stringify(after), actor.id, row.version, teamVersion)
        .run();
      if (result.meta.changes) {
        if (op.type === 'delete' || op.type === 'restore') await cleanLinks(req);
        return json({ owner: actor.id, state: visible(after), version: row.version + 1 });
      }
    }
    throw new AccessError('Another change is being saved. Please try again.', 409);
  } catch (e) {
    return failure(e);
  }
}
