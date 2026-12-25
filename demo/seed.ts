// Made-up practice data, dated relative to the first visit.
import type { Database } from 'sql.js';
import { dateKey } from '../lib/calendar';
import type { Item, Rating, State, Status } from '../lib/model';
import type { Team } from '../lib/shared-model';
import { people } from './people';

const { sam, riley } = people;
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
};
const at = (days: number) => daysAgo(days).toISOString();

const drill = (id: string, skill: string, cue: string, status: Status, days: number): Item => ({
  id,
  skill,
  cue,
  context: '',
  status,
  created_at: at(days),
  updated_at: at(days),
  times_logged: 1,
});

function practice(items: Item[], ratings: [string, Rating, number, string?][]) {
  return ratings.map(([id, rating, days, note = ''], index) => ({
    id: `session-${index}-${id}`,
    date: dateKey(daysAgo(days)),
    items: [id],
    snapshots: [structuredClone(items.find((item) => item.id === id)!)],
    ratings: { [id]: { rating, note } },
    completed_at: at(days),
  }));
}

function samState(): State {
  const items = [
    drill('drop', 'Third shot drops', 'Soft hands, finish low', 'critical', 24),
    drill('dink', 'Crosscourt dinks', 'Aim for the outside foot', 'critical', 20),
    drill('reset', 'Resets from mid-court', 'Quiet paddle, let it come', 'critical', 15),
    drill('speedup', 'Backhand counter', 'Paddle up, short punch', 'later', 12),
    drill('lob', 'Lob recovery', 'Turn and run, no backpedal', 'later', 9),
    drill('return', 'Deep returns', 'Hit through, then move in', 'done', 30),
    drill('serve', 'Serve to the backhand', 'Same toss every time', 'done', 28),
    drill('note', 'Split step before the volley', '', 'inbox', 1),
  ];
  return {
    schema: 1,
    items,
    focus: ['drop', 'dink'],
    sessions: practice(items, [
      ['return', 'worse', 19],
      ['serve', 'same', 13],
      ['drop', 'worse', 11, 'Too much backswing'],
      ['return', 'better', 6, 'Landing past the kitchen line'],
      ['dink', 'worse', 4],
      ['serve', 'better', 2],
    ]),
    captures: [
      {
        id: 'note',
        item: 'note',
        text: 'Split step before the volley',
        date: at(1),
        triaged: false,
      },
    ],
    applied: [],
    reminders: [
      ['Dinking', 'Be patient. Wait for the high one.'],
      ['Dinking', 'Bend the knees, not the back.'],
      ['High Net Activity', 'Paddle in front of the chest.'],
      ['Dropping / Resets', 'Grip pressure 3 out of 10.'],
    ].map(([section, text], index) => ({
      id: `sam-reminder-${index}`,
      section: section as 'Dinking',
      text,
      created_at: at(10 - index),
      updated_at: at(10 - index),
    })),
  };
}

function rileyState(): State {
  const items = [
    drill('r-drive', 'Forehand drives', 'Brush up, roll it over', 'critical', 16),
    drill('r-poach', 'Poaching the middle', 'Go early or stay home', 'critical', 8),
    drill('r-lefty', 'Returning lefty serves', 'Start a step wider', 'later', 5),
  ];
  return {
    schema: 1,
    items,
    focus: ['r-drive', 'r-poach'],
    sessions: practice(items, [
      ['r-lefty', 'worse', 5],
      ['r-poach', 'worse', 3, 'Left the line open twice'],
    ]),
    captures: [],
    applied: [],
    reminders: [
      {
        id: 'riley-reminder',
        section: 'Drives',
        text: 'Drive at the hip, not the lines.',
        created_at: at(5),
        updated_at: at(5),
      },
    ],
  };
}

function team(): Team {
  const stamp = (by: string, days: number, editor = by) => ({
    created_by: by,
    updated_by: editor,
    created_at: at(days),
    updated_at: at(days),
  });
  return {
    schema: 1,
    reminders_personal: true,
    owner_id: sam.id,
    partner: { email: riley.email, name: riley.name, id: riley.id },
    names: { [sam.id]: sam.name, [riley.id]: riley.name },
    applied: [],
    data: {
      schema: 2,
      strategies: [
        {
          id: 'plan-drop',
          situation: 'Third Shot',
          trigger: 'They both stay back after the return',
          play: 'Drop it short and move in together',
          why: 'They have to hit up on the run.',
          status: 'working',
          linked_skill_id: 'drop',
          linked_skill_owner_id: sam.id,
          ...stamp(sam.id, 14, riley.id),
        },
        {
          id: 'plan-stack',
          situation: 'Serve & Return',
          trigger: 'Riley is serving from the left',
          play: 'Stack so both forehands cover the middle',
          why: '',
          status: 'testing',
          linked_skill_id: null,
          linked_skill_owner_id: null,
          ...stamp(riley.id, 7),
        },
        {
          id: 'plan-body',
          situation: 'At the Kitchen / Dinking',
          trigger: 'A dink floats above the net',
          play: 'Speed up at the right shoulder',
          why: 'It is the hardest spot to block.',
          status: 'working',
          linked_skill_id: null,
          linked_skill_owner_id: null,
          ...stamp(riley.id, 6),
        },
      ],
      opponent_notes: [
        { id: 'opp-1', text: 'Tall team: lobs do not work, keep it low', ...stamp(riley.id, 4) },
      ],
      partnership_notes: [
        { id: 'pair-1', text: 'Sam calls "mine" on anything down the middle', ...stamp(sam.id, 9) },
      ],
    },
  };
}

export function seed(sql: Database) {
  const tracker = 'INSERT INTO tracker(owner,version,data) VALUES(?,0,?)';
  sql.run(tracker, [sam.id, JSON.stringify(samState())]);
  sql.run(tracker, [riley.id, JSON.stringify(rileyState())]);
  sql.run("INSERT INTO shared_team(id,version,data) VALUES('pair',0,?)", [JSON.stringify(team())]);
}
