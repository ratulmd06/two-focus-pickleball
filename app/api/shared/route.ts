import { sharedRead, sharedWrite, json, failure } from '../../../lib/team-server';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    return json(await sharedRead(req, new URL(req.url).searchParams.get('backup') === '1'));
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    return json(await sharedWrite(req, await req.json()));
  } catch (e) {
    return failure(e);
  }
}
