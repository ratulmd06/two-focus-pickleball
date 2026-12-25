export type Status = 'inbox' | 'critical' | 'later' | 'done';
export type Rating = 'better' | 'same' | 'worse';
export type Item = {
  id: string;
  skill: string;
  cue: string;
  context: string;
  status: Status;
  created_at?: string | null;
  updated_at: string;
  times_logged: number;
};
export type Session = {
  id: string;
  date: string;
  items: string[];
  ratings: Record<string, { rating: Rating; note: string }>;
  completed_at: string | null;
  snapshots?: Item[];
};
export const reminderSections = [
  'Dinking',
  'High Net Activity',
  'Mid-Court',
  'Drives',
  'Dropping / Resets',
] as const;
export type ReminderSection = (typeof reminderSections)[number];
export type Reminder = {
  id: string;
  section: ReminderSection;
  text: string;
  created_at: string;
  updated_at: string;
};
export type State = {
  reminders?: Reminder[];
  schema: 1;
  items: Item[];
  focus: string[];
  sessions: Session[];
  captures: { id: string; item: string; text: string; date: string; triaged: boolean }[];
  applied: string[];
};
export type Op = { id: string; type: string; at: string; [key: string]: any };
export const initial = (): State => {
  const date = new Date().toISOString();
  const rows = [
    ['Sample drill 1', 'Sample cue 1', 'Sample context 1'],
    ['Sample drill 2', 'Sample cue 2', 'Sample context 2'],
    ['Sample drill 3', 'Sample cue 3', ''],
    ['Sample drill 4', 'Sample cue 4', ''],
    ['Sample drill 5', 'Sample cue 5', ''],
    ['Sample drill 6', 'Sample cue 6', ''],
    ['Sample drill 7', '', ''],
    ['Sample drill 8', '', ''],
    ['Sample drill 9', '', ''],
  ];
  return {
    schema: 1,
    items: rows.map((r, i) => ({
      id: `seed-${i + 1}`,
      skill: r[0],
      cue: r[1],
      context: r[2],
      status: i < 4 ? 'critical' : 'later',
      created_at: date,
      updated_at: date,
      times_logged: 0,
    })),
    focus: ['seed-1', 'seed-2'],
    sessions: [],
    captures: [],
    applied: [],
    reminders: [],
  };
};
const clean = (v: any, max = 240) => {
  if (typeof v !== 'string' || v.length > max) throw Error('Please use shorter text.');
  return v.trim();
};
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
export function apply(state: State, op: Op): State {
  if (!op || typeof op.id !== 'string' || op.id.length > 100 || !Number.isFinite(Date.parse(op.at)))
    throw Error('Invalid change.');
  if (state.applied.includes(op.id)) return state;
  const s: State = structuredClone(state);
  s.reminders ??= [];
  let item = s.items.find((i) => i.id === op.item);
  if (op.type === 'capture') {
    const text = clean(op.text);
    if (!text) throw Error('Write one thing to work on.');
    item = s.items.find((i) => norm(i.skill) === norm(text));
    if (!item) {
      item = {
        id: op.id,
        skill: text,
        cue: '',
        context: '',
        status: 'inbox',
        created_at: op.at,
        updated_at: op.at,
        times_logged: 0,
      };
      s.items.push(item);
    }
    item.times_logged++;
    item.updated_at = op.at;
    s.captures.push({ id: op.id, item: item.id, text, date: op.at, triaged: false });
  } else if (op.type === 'focus') {
    if (
      !Array.isArray(op.items) ||
      op.items.length > 2 ||
      new Set(op.items).size !== op.items.length ||
      !op.items.every((id: string) => s.items.some((i) => i.id === id && i.status === 'critical'))
    )
      throw Error('Choose up to two different drills from Work On Now.');
    s.focus = op.items;
  } else if (op.type === 'rate-focus') {
    if (!item || !s.focus.includes(item.id))
      throw Error('This drill is no longer in Current Focus. Refresh your list.');
    if (
      !['better', 'same', 'worse'].includes(op.rating) ||
      typeof op.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(op.date)
    )
      throw Error('Invalid rating.');
    s.sessions.push({
      id: op.id,
      date: op.date,
      items: [item.id],
      snapshots: [structuredClone(item)],
      ratings: { [item.id]: { rating: op.rating, note: clean(op.note || '') } },
      completed_at: op.at,
    });
    item.status = op.rating === 'worse' ? 'later' : 'done';
    item.updated_at = op.at;
    s.focus = s.focus.filter((id) => id !== item!.id);
    s.captures.filter((c) => c.item === item!.id).forEach((c) => (c.triaged = true));
  } else if (op.type === 'history-note') {
    const session = s.sessions.find((x) => x.id === op.session);
    if (!session?.ratings[op.item]) throw Error('This history entry no longer exists.');
    session.ratings[op.item].note = clean(op.note || '');
  } else if (op.type === 'reminder-add' || op.type === 'reminder-edit') {
    if (!reminderSections.includes(op.section)) throw Error('Choose a reminder section.');
    if (typeof op.text !== 'string' || !op.text.trim()) throw Error('Write a reminder first.');
    const text = op.text.trim().replace(/[\r\n]+/g, ' ');
    if (op.type === 'reminder-add')
      s.reminders.push({
        id: op.id,
        section: op.section,
        text,
        created_at: op.at,
        updated_at: op.at,
      });
    else {
      const reminder = s.reminders.find((r) => r.id === op.reminder);
      if (!reminder) throw Error('This reminder no longer exists.');
      reminder.text = text;
      reminder.section = op.section;
      reminder.updated_at = op.at;
    }
  } else if (op.type === 'reminder-delete') {
    s.reminders = s.reminders.filter((r) => r.id !== op.reminder);
  } else if (op.type === 'rate') {
    // Accept operations queued by the previous app without rewriting old history.

    if (!['better', 'same', 'worse'].includes(op.rating) || !/^\d{4}-\d{2}-\d{2}$/.test(op.date))
      throw Error('Invalid rating.');
    let session = s.sessions.find((x) => x.id === op.date);
    if (!session) {
      if (s.focus.length !== 2) throw Error('Choose two focus drills first.');
      session = {
        id: op.date,
        date: op.date,
        items: [...s.focus],
        snapshots: s.focus.map((id) => structuredClone(s.items.find((i) => i.id === id)!)),
        ratings: {},
        completed_at: null,
      };
      s.sessions.push(session);
    }
    if (!session.items.includes(op.item)) throw Error('This item is not in today’s session.');
    session.ratings[op.item] = { rating: op.rating, note: clean(op.note || '') };
    session.completed_at = session.items.every((id) => session!.ratings[id])
      ? session.completed_at || op.at
      : null;
  } else if (op.type === 'edit' || op.type === 'status') {
    if (!item) throw Error('This item no longer exists.');
    if (op.type === 'edit') {
      item.skill = clean(op.skill);
      item.cue = clean(op.cue);
      if (!item.skill) throw Error('Give this drill a name.');
    }
    if (op.status !== undefined) {
      if (!['inbox', 'critical', 'later', 'done'].includes(op.status))
        throw Error('Invalid status.');
      if (
        op.status === 'critical' &&
        item.status !== 'critical' &&
        s.items.filter((i) => i.status === 'critical').length >= 4
      )
        throw Error('Work On Now is full: 4 of 4. Move a drill to Work On Later or Done first.');
      item.status = op.status;
      if (item.status !== 'critical') s.focus = s.focus.filter((id) => id !== item!.id);
      s.captures.filter((c) => c.item === item!.id).forEach((c) => (c.triaged = true));
    }
    item.updated_at = op.at;
  } else if (op.type === 'triage') {
    s.captures.filter((c) => c.item === op.item).forEach((c) => (c.triaged = true));
  } else if (op.type === 'delete') {
    if (!item) throw Error('This item no longer exists.');
    s.items = s.items.filter((i) => i.id !== op.item);
    s.focus = s.focus.filter((id) => id !== op.item);
    s.captures = s.captures.filter((c) => c.item !== op.item);
    // Preserve dated session records for export. Deleted names stay explicit in history.
  } else if (op.type === 'restore') {
    const restored = validateSnapshot(op.snapshot);
    const ids = [...s.applied, ...restored.applied];
    Object.assign(s, restored);
    s.applied = [...new Set(ids)];
  } else throw Error('Unknown change.');
  s.applied.push(op.id);
  return s;
}
export function improved(s: State, id: string) {
  const r = s.sessions
    .filter((x) => x.completed_at && x.items.includes(id))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 2);
  return r.length === 2 && r.every((x) => x.ratings[id]?.rating === 'better');
}

export function validateSnapshot(value: any): State {
  const bad = () => {
    throw Error('This is not a valid Two Focus backup.');
  };
  if (
    !value ||
    value.schema !== 1 ||
    !Array.isArray(value.items) ||
    !Array.isArray(value.sessions) ||
    !Array.isArray(value.focus) ||
    !Array.isArray(value.captures) ||
    !Array.isArray(value.applied)
  )
    bad();
  const str = (v: any, max = 240) => typeof v === 'string' && v.length <= max;
  const date = (v: any) => str(v, 50) && Number.isFinite(Date.parse(v));
  if (
    value.items.length > 5000 ||
    value.sessions.length > 10000 ||
    value.captures.length > 20000 ||
    value.applied.length > 100000
  )
    bad();
  for (const i of value.items)
    if (
      !i ||
      !str(i.id, 100) ||
      !str(i.skill) ||
      !i.skill.trim() ||
      !str(i.cue) ||
      !str(i.context) ||
      !['inbox', 'critical', 'later', 'done'].includes(i.status) ||
      !(i.created_at == null || i.created_at === '' || date(i.created_at)) ||
      !date(i.updated_at) ||
      !Number.isInteger(i.times_logged) ||
      i.times_logged < 0
    )
      bad();
  if (
    new Set(value.items.map((i: Item) => i.id)).size !== value.items.length ||
    value.items.filter((i: Item) => i.status === 'critical').length > 4
  )
    bad();
  if (
    value.focus.length > 2 ||
    new Set(value.focus).size !== value.focus.length ||
    !value.focus.every((id: string) =>
      value.items.some((i: Item) => i.id === id && i.status === 'critical'),
    )
  )
    bad();
  if (new Set(value.sessions.map((s: Session) => s.id)).size !== value.sessions.length) bad();
  for (const s of value.sessions) {
    if (
      !s ||
      !str(s.date, 10) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(s.date) ||
      !str(s.id, 100) ||
      !Array.isArray(s.items) ||
      s.items.length < 1 ||
      s.items.length > 2 ||
      new Set(s.items).size !== s.items.length ||
      !s.items.every((id: any) => str(id, 100)) ||
      !s.ratings ||
      typeof s.ratings !== 'object'
    )
      bad();
    if (s.snapshots !== undefined) {
      if (!Array.isArray(s.snapshots) || s.snapshots.length !== s.items.length) bad();
      validateSnapshot({
        schema: 1,
        items: s.snapshots,
        focus: [],
        sessions: [],
        captures: [],
        applied: [],
      });
      if (!s.snapshots.every((i: Item) => s.items.includes(i.id))) bad();
    }
    for (const [id, r] of Object.entries(s.ratings) as [string, any][])
      if (
        !s.items.includes(id) ||
        !r ||
        !['better', 'same', 'worse'].includes(r.rating) ||
        !str(r.note)
      )
        bad();
    if (
      s.completed_at !== null &&
      (!date(s.completed_at) || !s.items.every((id: string) => s.ratings[id]))
    )
      bad();
  }
  for (const c of value.captures)
    if (
      !c ||
      !str(c.id, 100) ||
      !str(c.item, 100) ||
      !str(c.text) ||
      !date(c.date) ||
      typeof c.triaged !== 'boolean'
    )
      bad();
  if (value.reminders !== undefined) {
    if (
      !Array.isArray(value.reminders) ||
      new Set(value.reminders.map((r: Reminder) => r.id)).size !== value.reminders.length
    )
      bad();
    for (const r of value.reminders)
      if (
        !r ||
        !str(r.id, 100) ||
        !reminderSections.includes(r.section) ||
        typeof r.text !== 'string' ||
        !r.text.trim() ||
        /[\r\n]/.test(r.text) ||
        !date(r.created_at) ||
        !date(r.updated_at)
      )
        bad();
  }
  if (!value.applied.every((id: any) => str(id, 100))) bad();
  return { ...structuredClone(value), reminders: structuredClone(value.reminders || []) } as State;
}
