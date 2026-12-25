import { reminderSections, type Reminder, type State } from './model';
export const situations = [
  'Serve & Return',
  'Third Shot',
  'Transition (Mid-Court)',
  'At the Kitchen / Dinking',
  'Defense / Pushed Back',
  'Scoring Situations (up big, down big, game point)',
] as const;
export type Situation = (typeof situations)[number];
export type StrategyStatus = 'testing' | 'working' | 'retired';
export const strategyLabels: Record<StrategyStatus, string> = {
  testing: 'Trying it out',
  working: 'Works',
  retired: 'Retired',
};
export type Stamp = {
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
};
export type Strategy = Stamp & {
  id: string;
  situation: Situation;
  trigger: string;
  play: string;
  why: string;
  status: StrategyStatus;
  linked_skill_id: string | null;
  linked_skill_owner_id: string | null;
  foreign_link?: boolean;
};
export type SharedNote = Stamp & { id: string; text: string };
export type SharedReminder = Reminder & Stamp;
export type SharedData = {
  schema: 1 | 2;
  strategies: Strategy[];
  opponent_notes: SharedNote[];
  partnership_notes: SharedNote[];
  reminders?: SharedReminder[];
};
export type Team = {
  schema: 1;
  reminders_personal?: boolean;
  owner_id: string;
  partner: { email: string; name: string; id: string | null } | null;
  names: Record<string, string>;
  data: SharedData;
  applied: string[];
};
export type Actor = { id: string; email: string; name: string; isOwner: boolean };
export function createTeam(actor: Actor, personal?: State): Team {
  return {
    schema: 1,
    owner_id: actor.id,
    partner: null,
    names: { [actor.id]: actor.name },
    applied: [...(personal?.applied || [])],
    data: {
      schema: 1,
      strategies: [],
      opponent_notes: [],
      partnership_notes: [],
      reminders: (personal?.reminders || []).map((r) => ({
        ...r,
        created_by: actor.id,
        updated_by: actor.id,
      })),
    },
  };
}
function text(v: unknown, required = false) {
  if (typeof v !== 'string') throw Error('Please enter text.');
  const t = v.trim().replace(/[\r\n]+/g, ' ');
  if (required && !t) throw Error('Fill in When to use it and What to do before saving.');
  return t;
}
export function applyShared(team: Team, op: any, actor: Actor, at: string, personal: State): Team {
  if (!op || typeof op.id !== 'string' || !op.id || op.id.length > 100)
    throw Error('Invalid change.');
  if (team.applied.includes(op.id)) return team;
  const t: Team = structuredClone(team);
  const stamp = { created_by: actor.id, updated_by: actor.id, created_at: at, updated_at: at };
  if (op.type === 'partner-set') {
    if (!actor.isOwner) throw Error('Only the owner can manage partner access.');
    const email = text(op.email).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email === actor.email)
      throw Error('Enter your partner’s sign-in email.');
    const name = text(op.name) || 'Partner';
    t.partner = { email, name, id: t.partner?.email === email ? t.partner.id : null };
    if (t.partner.id) t.names[t.partner.id] = name;
  } else if (op.type === 'partner-remove') {
    if (!actor.isOwner) throw Error('Only the owner can remove partner access.');
    t.partner = null;
  } else if (op.type === 'name') {
    const name = text(op.name);
    if (!name) throw Error('Enter the name to show beside your shared notes.');
    t.names[actor.id] = name;
  } else if (op.type === 'strategy-save') {
    if (!situations.includes(op.situation)) throw Error('Choose a situation.');
    const trigger = text(op.trigger, true),
      play = text(op.play, true),
      why = text(op.why || '');
    const card = t.data.strategies.find((s) => s.id === op.strategy);
    if (op.strategy && !card)
      throw Error('This strategy was deleted. Add a new one to keep your changes.');
    let link = card?.linked_skill_id || null,
      linkOwner = card?.linked_skill_owner_id || null;
    if (op.linked_skill_id !== undefined) {
      link = op.linked_skill_id || null;
      linkOwner = link ? actor.id : null;
      if (link && !personal.items.some((i) => i.id === link))
        throw Error('That drill is no longer available. Choose another or remove the link.');
    }
    if (card)
      Object.assign(card, {
        situation: op.situation,
        trigger,
        play,
        why,
        linked_skill_id: link,
        linked_skill_owner_id: linkOwner,
        updated_by: actor.id,
        updated_at: at,
      });
    else
      t.data.strategies.push({
        id: op.id,
        situation: op.situation,
        trigger,
        play,
        why,
        status: 'testing',
        linked_skill_id: link,
        linked_skill_owner_id: linkOwner,
        ...stamp,
      });
  } else if (op.type === 'strategy-status') {
    const card = t.data.strategies.find((s) => s.id === op.strategy);
    if (!card) throw Error('This strategy no longer exists.');
    if (!['testing', 'working', 'retired'].includes(op.status))
      throw Error('Choose a strategy status.');
    card.status = op.status;
    card.updated_by = actor.id;
    card.updated_at = at;
  } else if (op.type === 'strategy-delete') {
    t.data.strategies = t.data.strategies.filter((s) => s.id !== op.strategy);
  } else if (op.type === 'note-save' || op.type === 'note-delete') {
    if (!['opponent_notes', 'partnership_notes'].includes(op.collection))
      throw Error('Choose a notes section.');
    const key = op.collection as 'opponent_notes' | 'partnership_notes';
    if (op.type === 'note-delete') t.data[key] = t.data[key].filter((n) => n.id !== op.note);
    else {
      const value = text(op.text);
      if (!value) throw Error('Write a note first.');
      const note = t.data[key].find((n) => n.id === op.note);
      if (op.note && !note) throw Error('This note was deleted.');
      if (note) Object.assign(note, { text: value, updated_by: actor.id, updated_at: at });
      else t.data[key].push({ id: op.id, text: value, ...stamp });
    }
  } else if (op.type.startsWith('reminder-')) {
    throw Error('Reminders are now personal. Reopen the app to edit yours.');
  } else if (op.type === 'shared-restore') {
    t.data = validateShared(op.data); // Access grants are never imported from a backup.
  } else throw Error('Unknown shared change.');
  t.applied.push(op.id);
  return t;
}
export function validateShared(value: any): SharedData {
  if (
    !value ||
    ![1, 2].includes(value.schema) ||
    !['strategies', 'opponent_notes', 'partnership_notes'].every((k) => Array.isArray(value[k]))
  )
    throw Error('Invalid shared backup.');
  const stamp = (i: any) =>
    i &&
    typeof i.id === 'string' &&
    typeof i.created_by === 'string' &&
    typeof i.updated_by === 'string' &&
    Number.isFinite(Date.parse(i.created_at)) &&
    Number.isFinite(Date.parse(i.updated_at));
  for (const key of ['strategies', 'opponent_notes', 'partnership_notes']) {
    if (
      new Set(value[key].map((i: any) => i.id)).size !== value[key].length ||
      !value[key].every(stamp)
    )
      throw Error('Invalid shared backup.');
  }
  for (const c of value.strategies)
    if (
      !situations.includes(c.situation) ||
      typeof c.trigger !== 'string' ||
      !c.trigger.trim() ||
      typeof c.play !== 'string' ||
      !c.play.trim() ||
      typeof c.why !== 'string' ||
      !['testing', 'working', 'retired'].includes(c.status) ||
      (c.linked_skill_id !== null && typeof c.linked_skill_id !== 'string') ||
      (c.linked_skill_owner_id !== null && typeof c.linked_skill_owner_id !== 'string')
    )
      throw Error('Invalid strategy in backup.');
  for (const n of [...value.opponent_notes, ...value.partnership_notes])
    if (typeof n.text !== 'string' || !n.text.trim()) throw Error('Invalid note in backup.');
  return {
    schema: 2,
    strategies: structuredClone(value.strategies),
    opponent_notes: structuredClone(value.opponent_notes),
    partnership_notes: structuredClone(value.partnership_notes),
  };
}
export function sharedView(team: Team, actor: Actor) {
  const data = structuredClone(team.data);
  for (const c of data.strategies) {
    if (c.linked_skill_owner_id && c.linked_skill_owner_id !== actor.id) {
      c.foreign_link = true;
      c.linked_skill_id = null;
      c.linked_skill_owner_id = null;
    }
  }
  return {
    data,
    names: team.names,
    me: { id: actor.id, name: team.names[actor.id] || actor.name, isOwner: actor.isOwner },
    partner: actor.isOwner ? team.partner : undefined,
  };
}
