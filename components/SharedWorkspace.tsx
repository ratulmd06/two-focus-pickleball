'use client';
import { useEffect, useRef, useState } from 'react';
import { Plus, ChevronLeft, ArrowUpRight, X, Trash2, Check, RefreshCw } from 'lucide-react';
import {
  situations,
  strategyLabels,
  type Situation,
  type StrategyStatus,
  type SharedData,
} from '../lib/shared-model';
import { reminderSections, type Item } from '../lib/model';
import { addedDate, reminderHelp } from '../lib/presentation';
type Payload = {
  data: SharedData;
  names: Record<string, string>;
  me: { id: string; name: string; isOwner: boolean };
  partner?: { email: string; name: string; id: string | null } | null;
};
type Props = {
  mode: 'strategy' | 'partner';
  items: Item[];
  onBack: () => void;
  onDrill: (item: Item) => void;
};
export default function SharedWorkspace({ mode, items, onBack, onDrill }: Props) {
  const [payload, setPayload] = useState<Payload | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState<Situation | null>(null),
    [notes, setNotes] = useState<'opponent_notes' | 'partnership_notes' | null>(null),
    [group, setGroup] = useState<StrategyStatus>('working');
  const [draft, setDraft] = useState<any>(null),
    [confirm, setConfirm] = useState(false),
    [noteText, setNoteText] = useState({ opponent_notes: '', partnership_notes: '' }),
    [partnerEmail, setPartnerEmail] = useState(''),
    [partnerName, setPartnerName] = useState(''),
    [displayName, setDisplayName] = useState(''),
    [message, setMessage] = useState('');
  const retryOp = useRef<{ key: string; id: string } | null>(null),
    inFlight = useRef(false),
    mounted = useRef(true),
    form = useRef<HTMLElement>(null);
  async function refresh() {
    try {
      const r = await fetch('/api/shared', { cache: 'no-store' });
      const d = (await r.json()) as Payload & { error?: string };
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          setPayload(null);
          setDraft(null);
        }
        throw Error(d.error || 'Cannot load shared notes.');
      }
      if (mounted.current) {
        setPayload(d);
        setError('');
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    }
  }
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible' && !inFlight.current) void refresh();
    }, 20000);
    const resume = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      mounted.current = false;
      clearInterval(tick);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);
  useEffect(() => {
    if (payload) {
      setPartnerEmail(payload.partner?.email || '');
      setPartnerName(payload.partner?.name || '');
      setDisplayName(payload.me.name);
    }
  }, [payload?.partner?.email, payload?.partner?.name, payload?.me.name]);
  useEffect(() => {
    if (!draft) return;
    const previous = document.activeElement as HTMLElement;
    form.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraft(null);
        setConfirm(false);
      }
      if (e.key === 'Tab') {
        const all = Array.from(
          form.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input,textarea,select,a[href]',
          ) || [],
        );
        if (e.shiftKey && document.activeElement === all[0]) {
          e.preventDefault();
          all.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
          e.preventDefault();
          all[0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [!!draft]);
  async function save(op: any) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const key = JSON.stringify(op);
      if (retryOp.current?.key !== key) retryOp.current = { key, id: crypto.randomUUID() };
      const r = await fetch('/api/shared', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...op, id: retryOp.current.id }),
      });
      const d = (await r.json()) as Payload & { error?: string };
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) setPayload(null);
        throw Error(d.error || 'Not saved. Try again.');
      }
      retryOp.current = null;
      setPayload(d);
      setMessage('Saved for both of you.');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  function edit(value: any) {
    setConfirm(false);
    setMessage('');
    setDraft(value);
  }
  const by = (value: { created_by: string; updated_by: string; created_at: string }) => (
    <small className="added-date">
      {addedDate(value.created_at)} · Added by{' '}
      {payload?.names[value.created_by] || 'Former partner'}
      {value.updated_by !== value.created_by && (
        <> · Edited by {payload?.names[value.updated_by] || 'Former partner'}</>
      )}
    </small>
  );
  const titles = { strategy: 'Strategy.', partner: 'Partner access.' };
  const situationName = (s: Situation) =>
    s.startsWith('Scoring Situations') ? 'Scoring Situations' : s;
  const help: Record<Situation, string> = {
    'Serve & Return': 'The first two shots of a point.',
    'Third Shot': 'Choose the shot that helps you move forward.',
    'Transition (Mid-Court)': 'Move through the middle of the court together.',
    'At the Kitchen / Dinking': 'Build the point and find an opening at the kitchen.',
    'Defense / Pushed Back': 'Stay in the point and work your way forward.',
    'Scoring Situations (up big, down big, game point)':
      'Plans for a big lead, a comeback, or game point.',
  };
  const openSituation = (s: Situation) => {
    setTab(s);
    setNotes(null);
    const cards = payload?.data.strategies.filter((c) => c.situation === s) || [];
    setGroup(
      cards.some((c) => c.status === 'working')
        ? 'working'
        : cards.some((c) => c.status === 'testing') || !cards.length
          ? 'testing'
          : 'retired',
    );
  };
  const nextStatus: Record<StrategyStatus, StrategyStatus> = {
    testing: 'working',
    working: 'retired',
    retired: 'testing',
  };

  return (
    <>
      <main className="maintenance redesigned" inert={draft ? true : undefined}>
        <button
          className="back-link"
          onClick={() => {
            if (mode === 'strategy' && (tab || notes)) {
              setTab(null);
              setNotes(null);
            } else onBack();
          }}
        >
          <ChevronLeft size={17} />{' '}
          {mode === 'strategy' && (tab || notes)
            ? 'Back to all situations'
            : mode === 'partner'
              ? 'Back to Settings & backup'
              : 'Back to practice menu'}
        </button>
        <div className="eyebrow">
          {mode === 'partner'
            ? 'YOUR TWO-PERSON APP'
            : tab || notes
              ? 'STRATEGY · SHARED WITH YOUR PARTNER'
              : 'SHARED WITH YOUR PARTNER'}
        </div>
        <h1>
          {mode === 'partner'
            ? titles.partner
            : tab
              ? situationName(tab) + '.'
              : notes
                ? notes === 'opponent_notes'
                  ? 'Opponent notes.'
                  : 'Partnership notes.'
                : titles.strategy}
        </h1>
        <p className="intro">
          {mode === 'partner'
            ? 'Use separate sign-ins. Your drills and reminders stay private; game plans are shared.'
            : tab
              ? help[tab]
              : notes
                ? notes === 'opponent_notes'
                  ? 'What you notice about opponents and how they play.'
                  : 'Your signals, court coverage, and agreements as a pair.'
                : 'Where is the point happening? Tap a situation.'}
        </p>
        {error && (
          <div className="sync-panel" role="alert">
            <p>{error}</p>
            <button className="secondary" onClick={refresh}>
              <RefreshCw size={16} /> Try again
            </button>
          </div>
        )}
        {!payload && !error && <p role="status">Loading your shared notes…</p>}
        {payload && mode === 'strategy' && (
          <>
            {!tab && !notes && (
              <>
                <div className="overview-grid">
                  {situations.map((s) => {
                    const plans = payload.data.strategies.filter((c) => c.situation === s);
                    const works = plans.filter((c) => c.status === 'working').length;
                    const trying = plans.some((c) => c.status === 'testing');
                    return (
                      <button
                        className={'overview-tile ' + (!plans.length ? 'empty-tile' : '')}
                        key={s}
                        onClick={() => openSituation(s)}
                      >
                        <h2>{situationName(s)}</h2>
                        <div className="tile-foot">
                          {plans.length ? (
                            <>
                              <p>
                                {plans.length} {plans.length === 1 ? 'plan' : 'plans'}
                              </p>
                              <span
                                className={'pill ' + (works ? 'lime' : trying ? 'outline' : 'gray')}
                              >
                                {works
                                  ? `${works} ${works === 1 ? 'works' : 'work'}`
                                  : trying
                                    ? 'Trying it out'
                                    : 'Retired'}
                              </span>
                            </>
                          ) : (
                            <p>No plans yet. Tap to add one.</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="overview-grid notes-tiles">
                  {(['opponent_notes', 'partnership_notes'] as const).map((collection) => (
                    <button
                      className="overview-tile tinted"
                      key={collection}
                      onClick={() => setNotes(collection)}
                    >
                      <h2>
                        {collection === 'opponent_notes' ? 'Opponent notes' : 'Partnership notes'}
                      </h2>
                      <p>
                        {payload.data[collection].length}{' '}
                        {payload.data[collection].length === 1 ? 'note' : 'notes'}
                      </p>
                    </button>
                  ))}
                </div>
              </>
            )}
            {tab && (
              <>
                <div
                  className="segmented plan-switch"
                  role="group"
                  aria-label="Show plans by status"
                >
                  {(['working', 'testing', 'retired'] as StrategyStatus[]).map((status) => (
                    <button
                      key={status}
                      className={group === status ? 'active' : ''}
                      aria-pressed={group === status}
                      onClick={() => setGroup(status)}
                    >
                      {status === 'testing' ? 'Trying' : strategyLabels[status]} ·{' '}
                      {
                        payload.data.strategies.filter(
                          (c) => c.situation === tab && c.status === status,
                        ).length
                      }
                    </button>
                  ))}
                </div>
                <div className="plan-list">
                  {payload.data.strategies
                    .filter((c) => c.situation === tab && c.status === group)
                    .map((c) => (
                      <article className="plan-card" key={c.id}>
                        <div className="plan-top">
                          <button
                            className={
                              'pill status-cycle ' +
                              (c.status === 'working'
                                ? 'lime'
                                : c.status === 'testing'
                                  ? 'outline'
                                  : 'gray')
                            }
                            disabled={busy}
                            title={'Change to ' + strategyLabels[nextStatus[c.status]]}
                            aria-label={
                              strategyLabels[c.status] +
                              '. Change to ' +
                              strategyLabels[nextStatus[c.status]]
                            }
                            onClick={() =>
                              save({
                                type: 'strategy-status',
                                strategy: c.id,
                                status: nextStatus[c.status],
                              })
                            }
                          >
                            {strategyLabels[c.status]}
                          </button>
                          <button
                            className="text-edit"
                            onClick={() =>
                              edit({
                                ...c,
                                kind: 'strategy',
                                link: c.foreign_link ? '__keep__' : c.linked_skill_id || '',
                              })
                            }
                          >
                            Edit
                          </button>
                        </div>
                        <div className="eyebrow">WHEN TO USE IT</div>
                        <h2>{c.trigger}</h2>
                        <div className="eyebrow">WHAT TO DO</div>
                        <p className="plan-play">{c.play}</p>
                        {c.why && <p className="plan-why">Why it works: {c.why}</p>}
                        {c.foreign_link ? (
                          <p className="neutral-link">Linked drill (not yours)</p>
                        ) : c.linked_skill_id && items.some((i) => i.id === c.linked_skill_id) ? (
                          <button
                            className="secondary drill-chip"
                            onClick={() => onDrill(items.find((i) => i.id === c.linked_skill_id)!)}
                          >
                            Open drill: {items.find((i) => i.id === c.linked_skill_id)!.skill}
                            <ArrowUpRight size={14} />
                          </button>
                        ) : null}
                        <small className="plan-credit">
                          Added by {payload.names[c.created_by] || 'Former partner'} ·{' '}
                          {addedDate(c.created_at).replace(/^Added /, '')}
                          {c.updated_by !== c.created_by && (
                            <> · Edited by {payload.names[c.updated_by] || 'Former partner'}</>
                          )}
                        </small>
                      </article>
                    ))}
                </div>
                {!payload.data.strategies.some(
                  (c) => c.situation === tab && c.status === group,
                ) && (
                  <p className="empty-list">
                    No{' '}
                    {group === 'testing'
                      ? 'plans you’re trying'
                      : group === 'working'
                        ? 'working plans'
                        : 'retired plans'}{' '}
                    here yet.
                  </p>
                )}
                <button
                  className="primary full add-plan"
                  onClick={() =>
                    edit({
                      kind: 'strategy',
                      situation: tab,
                      trigger: '',
                      play: '',
                      why: '',
                      link: '',
                    })
                  }
                >
                  <Plus size={20} /> Add strategy
                </button>
                <p className="section-help">
                  Tap a plan’s status to change it: Trying it out → Works → Retired.
                </p>
              </>
            )}
            {notes && (
              <section className="notes-list">
                {payload.data[notes].map((note) => (
                  <article className="personal-reminder-card" key={note.id}>
                    <p>{note.text}</p>
                    <div className="reminder-card-foot">
                      {by(note)}
                      <button
                        className="text-edit"
                        onClick={() => edit({ ...note, kind: 'note', collection: notes })}
                      >
                        Edit
                      </button>
                    </div>
                  </article>
                ))}
                <form
                  className="shared-note-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await save({ type: 'note-save', collection: notes, text: noteText[notes] }))
                      setNoteText({ ...noteText, [notes]: '' });
                  }}
                >
                  <label className="sr-only" htmlFor="new-shared-note">
                    Add note
                  </label>
                  <input
                    id="new-shared-note"
                    value={noteText[notes]}
                    onChange={(e) => setNoteText({ ...noteText, [notes]: e.target.value })}
                    placeholder={
                      notes === 'opponent_notes'
                        ? 'e.g. Lefty, weak backhand dink'
                        : 'e.g. I cover the middle'
                    }
                  />
                  <button className="primary" disabled={busy || !noteText[notes].trim()}>
                    <Plus size={18} /> Add note
                  </button>
                </form>
              </section>
            )}
          </>
        )}
        {payload && mode === 'partner' && (
          <>
            <section className="settings-section">
              <h2>Your name</h2>
              <p className="section-help">This name appears beside shared items you add or edit.</p>
              <form
                className="shared-note-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await save({ type: 'name', name: displayName });
                }}
              >
                <input
                  aria-label="Your name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
                <button className="primary" disabled={busy}>
                  Save name
                </button>
              </form>
            </section>
            {payload.me.isOwner ? (
              <section className="settings-section">
                <h2>Your partner</h2>
                <p className="section-help">
                  Allow one partner’s sign-in email. You can remove access at any time.
                </p>
                <form
                  className="partner-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await save({ type: 'partner-set', email: partnerEmail, name: partnerName });
                  }}
                >
                  <label htmlFor="partner-email">Partner’s ChatGPT email</label>
                  <input
                    id="partner-email"
                    type="email"
                    required
                    value={partnerEmail}
                    onChange={(e) => setPartnerEmail(e.target.value)}
                  />
                  <label htmlFor="partner-name">Partner’s name</label>
                  <input
                    id="partner-name"
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                  />
                  <button className="primary full" disabled={busy}>
                    Allow this partner
                  </button>
                </form>
                <p className="section-help">
                  After saving, ask ChatGPT to invite this same email to this private app. Then send
                  your partner the app link. This form does not send an email invitation.
                </p>
                {payload.partner && (
                  <>
                    <p className="context">
                      {payload.partner.name} · {payload.partner.email}
                      {payload.partner.id ? ' · Has signed in' : ' · Waiting for first sign-in'}
                    </p>
                    <button
                      className="delete-link"
                      onClick={() => edit({ kind: 'remove-partner' })}
                    >
                      <Trash2 size={16} /> Remove partner’s access
                    </button>
                  </>
                )}
              </section>
            ) : (
              <section className="quiet-note">
                <h2>Your access</h2>
                <p className="section-help">
                  You can edit all shared plans and notes. Only the owner can change who has access.
                </p>
              </section>
            )}
          </>
        )}
        {payload && mode !== 'partner' && (
          <p className="section-help shared-refresh">
            Shared pages need a connection. Changes refresh every 20 seconds while this page is
            open. If you both edit the same item, the last saved change wins.
          </p>
        )}
        {message && (
          <p role="status" className="section-help">
            {message}
          </p>
        )}
      </main>
      {draft && (
        <div className="modal-backdrop" onClick={() => setDraft(null)}>
          <section
            className="sheet"
            ref={form}
            role="dialog"
            aria-modal="true"
            aria-labelledby="shared-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="sheet-close icon-button"
              aria-label="Close"
              onClick={() => setDraft(null)}
            >
              <X size={22} />
            </button>
            <div className="eyebrow">SHARED WITH YOUR PARTNER</div>
            <h2 id="shared-title">
              {draft.kind === 'strategy'
                ? draft.id
                  ? 'Edit strategy.'
                  : 'Add Strategy.'
                : draft.kind === 'remove-partner'
                  ? 'Remove partner’s access?'
                  : draft.id
                    ? 'Edit shared note.'
                    : 'Add reminder.'}
            </h2>
            <p className="section-help">
              {draft.kind === 'remove-partner'
                ? 'They will no longer be able to load or change app data. Previously downloaded copies cannot be recalled.'
                : 'Changes are saved for both of you. Your personal drills stay private.'}
            </p>
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
            {draft.kind === 'remove-partner' ? (
              <>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={async () => {
                    if (await save({ type: 'partner-remove' })) setDraft(null);
                  }}
                >
                  Remove access
                </button>
                <button className="secondary" onClick={() => setDraft(null)}>
                  Keep access
                </button>
              </>
            ) : (
              <>
                {draft.kind === 'strategy' && draft.id && (
                  <div className="segmented">
                    {(['testing', 'working', 'retired'] as StrategyStatus[]).map((status) => (
                      <button
                        key={status}
                        disabled={busy}
                        className={draft.status === status ? 'active' : ''}
                        onClick={async () => {
                          if (await save({ type: 'strategy-status', strategy: draft.id, status }))
                            setDraft({ ...draft, status });
                        }}
                      >
                        {strategyLabels[status]}
                      </button>
                    ))}
                  </div>
                )}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    let operation: any;
                    if (draft.kind === 'strategy')
                      operation = {
                        type: 'strategy-save',
                        strategy: draft.id,
                        situation: draft.situation,
                        trigger: draft.trigger,
                        play: draft.play,
                        why: draft.why,
                        ...(draft.link === '__keep__'
                          ? {}
                          : { linked_skill_id: draft.link || null }),
                      };
                    else if (draft.kind === 'note')
                      operation = {
                        type: 'note-save',
                        note: draft.id,
                        collection: draft.collection,
                        text: draft.text,
                      };
                    else
                      operation = {
                        type: draft.id ? 'reminder-edit' : 'reminder-add',
                        reminder: draft.id,
                        section: draft.section,
                        text: draft.text,
                      };
                    if (await save(operation)) setDraft(null);
                  }}
                >
                  {draft.kind === 'strategy' ? (
                    <>
                      <fieldset className="situation-picker">
                        <legend>Situation</legend>
                        <div className="situation-chips">
                          {situations.map((s) => (
                            <button
                              type="button"
                              className={draft.situation === s ? 'selected' : ''}
                              aria-pressed={draft.situation === s}
                              key={s}
                              onClick={() => setDraft({ ...draft, situation: s })}
                            >
                              {situationName(s)}
                            </button>
                          ))}
                        </div>
                      </fieldset>
                      <label htmlFor="trigger">When to use it</label>
                      <input
                        id="trigger"
                        required
                        value={draft.trigger}
                        onChange={(e) => setDraft({ ...draft, trigger: e.target.value })}
                        placeholder="e.g. They stay back after the return"
                      />
                      <label htmlFor="play">What to do</label>
                      <input
                        id="play"
                        required
                        value={draft.play}
                        onChange={(e) => setDraft({ ...draft, play: e.target.value })}
                        placeholder="One line describing your play"
                      />
                      <label htmlFor="why">Why it works (optional)</label>
                      <input
                        id="why"
                        value={draft.why}
                        onChange={(e) => setDraft({ ...draft, why: e.target.value })}
                      />
                      <label htmlFor="linked-drill">Link to one of your drills (optional)</label>
                      <select
                        id="linked-drill"
                        value={draft.link}
                        onChange={(e) => setDraft({ ...draft, link: e.target.value })}
                      >
                        {draft.foreign_link && (
                          <option value="__keep__">Keep linked drill (not yours)</option>
                        )}
                        <option value="">No linked drill</option>
                        {items.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.skill}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <>
                      <label htmlFor="shared-text">
                        {draft.kind === 'reminder' ? draft.section : 'Note'}
                      </label>
                      <input
                        id="shared-text"
                        required
                        value={draft.text}
                        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                      />
                    </>
                  )}
                  <button className="primary full" disabled={busy}>
                    {busy ? 'Saving…' : draft.kind === 'strategy' ? 'Save strategy' : 'Save note'}
                    <Check size={18} />
                  </button>
                </form>
                {draft.id &&
                  (confirm ? (
                    <div className="delete-confirm">
                      <p>
                        Delete this {draft.kind === 'strategy' ? 'strategy' : 'note'} for both of
                        you?
                      </p>
                      <button
                        className="danger"
                        disabled={busy}
                        onClick={async () => {
                          const op =
                            draft.kind === 'strategy'
                              ? { type: 'strategy-delete', strategy: draft.id }
                              : draft.kind === 'note'
                                ? {
                                    type: 'note-delete',
                                    collection: draft.collection,
                                    note: draft.id,
                                  }
                                : { type: 'reminder-delete', reminder: draft.id };
                          if (await save(op)) {
                            setDraft(null);
                            setConfirm(false);
                          }
                        }}
                      >
                        Delete for both of us
                      </button>
                      <button className="secondary" onClick={() => setConfirm(false)}>
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <button className="delete-link" onClick={() => setConfirm(true)}>
                      <Trash2 size={16} /> Delete {draft.kind === 'strategy' ? 'strategy' : 'note'}
                    </button>
                  ))}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
