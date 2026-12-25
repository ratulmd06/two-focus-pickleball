import { apply, validateSnapshot, type State } from './model';
import { validateShared, type SharedData } from './shared-model';
export function readBackup(
  data: any,
  owner: string,
  isOwner: boolean,
): { personal: State; shared: SharedData | null } {
  if (data.owner && data.owner !== owner)
    throw Error('This personal backup belongs to another account.');
  let personal = validateSnapshot(data.state);
  // Older shared Reminders belong to the original owner, never to the partner.
  if (data.shared?.schema === 1 && Array.isArray(data.shared.reminders) && isOwner) {
    personal = validateSnapshot({
      ...personal,
      reminders: data.shared.reminders.map(
        ({ id, section, text, created_at, updated_at }: any) => ({
          id,
          section,
          text,
          created_at,
          updated_at,
        }),
      ),
    });
  }
  for (const op of data.queue || []) personal = apply(personal, op);
  return { personal, shared: data.shared ? validateShared(data.shared) : null };
}
