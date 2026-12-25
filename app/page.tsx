'use client';
import { useEffect, useRef, useState } from 'react';
import PracticeCalendar, { WeekStrip } from '../components/PracticeCalendar';
import PersonalReminders from '../components/PersonalReminders';
import { readBackup } from '../lib/backup';
import SharedWorkspace from '../components/SharedWorkspace';
import { validateShared, type SharedData } from '../lib/shared-model';
import {
  ArrowUp,
  ArrowRight,
  ArrowDown,
  Plus,
  X,
  Menu,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  Sun,
  Moon,
  CloudCheck,
  CloudOff,
  RefreshCw,
  Trash2,
  ArrowUpRight,
} from 'lucide-react';
import {
  initial,
  apply,
  validateSnapshot,
  type State,
  type Item,
  type Op,
  type Status,
  type Rating,
} from '../lib/model';
import { readLocal, writeLocal, type Bundle } from '../lib/local';
import {
  statusLabels,
  statusHelp,
  ratingLabels,
  addedDate,
  oldestFirst,
} from '../lib/presentation';
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const ranks: { key: Rating; label: string; Icon: typeof ArrowUp }[] = [
  { key: 'better', label: 'Better', Icon: ArrowUp },
  { key: 'same', label: 'Same', Icon: ArrowRight },
  { key: 'worse', label: 'Needs More Work', Icon: ArrowDown },
];
function projected(b: Bundle) {
  let s = b.state;
  for (const o of b.queue) {
    try {
      s = apply(s, o);
    } catch {
      break;
    }
  }
  return s;
}
export default function Home() {
  const [state, setState] = useState<State>(initial);
  const [view, setView] = useState<
    | 'home'
    | 'backlog'
    | 'settings'
    | 'preferences'
    | 'reminders'
    | 'strategy'
    | 'partner'
    | 'calendar'
  >('home');
  const [sheet, setSheet] = useState<'add' | 'pick' | 'swap' | null>(null);
  const [calendarDay, setCalendarDay] = useState('');
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [drillTab, setDrillTab] = useState<Status>('critical');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [ready, setReady] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [accountOwner, setAccountOwner] = useState(false);
  const [theme, setTheme] = useState('system');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [restore, setRestore] = useState<State | null>(null);
  const [restoreShared, setRestoreShared] = useState<SharedData | null>(null);
  const bundle = useRef<Bundle | null>(null);
  const busy = useRef(false);
  const addField = useRef<HTMLInputElement>(null);
  const mutation = useRef(false);
  const writes = useRef<Promise<void>>(Promise.resolve());
  function display(b: Bundle) {
    bundle.current = b;
    setState(projected(b));
    setPending(b.queue.length);
    setLastSync(b.synced);
  }
  async function update(fn: (current: Bundle | null) => Bundle) {
    let result: Bundle | null = null;
    const job = writes.current.then(async () => {
      result = fn(bundle.current);
      await writeLocal(result);
      display(result);
    });
    writes.current = job.catch(() => {});
    await job;
    return result!;
  }
  async function sync() {
    if (busy.current) return;
    let denied = false;
    busy.current = true;
    setSyncing(true);
    try {
      const response = await fetch('/api/state', { cache: 'no-store' });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          denied = true;
          bundle.current = null;
          setState({
            ...initial(),
            items: [],
            focus: [],
            sessions: [],
            captures: [],
            reminders: [],
          });
        }
        throw Error(
          response.status === 401
            ? 'Sign in to save and sync your drills.'
            : response.status === 403
              ? 'You do not have access. Ask the owner to check your partner email.'
              : 'Cannot reach sync. Saved entries on this phone are safe.',
        );
      }
      const data = (await response.json()) as { owner: string; state: State; isOwner: boolean };
      if (!data.state || !data.owner) throw Error('Sign in to sync.');
      setAccountOwner(!!data.isOwner);
      const cached = await readLocal();
      await update((current) => ({
        owner: data.owner,
        state: data.state,
        queue:
          current && current.owner === data.owner
            ? current.queue
            : cached?.owner === data.owner
              ? cached.queue
              : [],
        synced: new Date().toISOString(),
      }));
      while (bundle.current!.queue.length) {
        const op = bundle.current!.queue[0];
        const r = await fetch('/api/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(op),
        });
        const d = (await r.json()) as { error?: string; state: State };
        if (!r.ok) throw Error(d.error || 'Sync paused.');
        await update((current) => ({
          ...current!,
          state: d.state,
          queue: current!.queue.filter((o) => o.id !== op.id),
          synced: new Date().toISOString(),
        }));
      }
      setSyncError('');
    } catch (e) {
      if (!denied && !bundle.current) {
        try {
          const saved = await readLocal();
          if (saved) display(saved);
        } catch {}
      }
      setSyncError((e as Error).message || 'Offline — changes will sync when you reopen online.');
    } finally {
      busy.current = false;
      setSyncing(false);
      setReady(true);
    }
  }
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!navigator.onLine) {
          const saved = await readLocal();
          if (saved && alive) display(saved);
        }
      } catch {
        setSyncError('This browser cannot save offline. Please allow website storage.');
      }
      if (alive) {
        setReady(true);
        void sync();
      }
    })();
    const t = localStorage.getItem('two-focus-theme') || 'system';
    setTheme(t);
    document.documentElement.dataset.theme = t;
    const resume = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    const retry = setInterval(() => {
      if (document.visibilityState === 'visible' && bundle.current?.queue.length) void sync();
    }, 30000);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator)
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          const warm = () =>
            reg.active?.postMessage({
              type: 'CACHE_SHELL',
              urls: performance
                .getEntriesByType('resource')
                .map((r) => r.name)
                .filter(
                  (u) => u.startsWith(location.origin) && /\.(js|css|png|svg|woff2)(\?|$)/.test(u),
                ),
            });
          warm();
          setTimeout(warm, 2500);
        })
        .catch(() => {});
    if (process.env.NODE_ENV === 'development' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then(async (registrations) => {
          const own = registrations.filter(
            (r) => r.active?.scriptURL === location.origin + '/sw.js',
          );
          for (const r of own) await r.unregister();
          if (own.length && navigator.serviceWorker.controller) location.reload();
        })
        .catch(() => {});
    }
    navigator.storage?.persist?.().catch(() => {});
    return () => {
      alive = false;
      clearInterval(retry);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(''), 4500);
      return () => clearTimeout(t);
    }
  }, [message]);
  useEffect(() => {
    if (sheet === 'add') addField.current?.focus();
  }, [sheet]);
  useEffect(() => {
    if (!sheet && !editing && !detailId) return;
    const previous = document.activeElement as HTMLElement;
    const dialog = document.querySelector('.sheet') as HTMLElement;
    const focusables = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input,textarea,select,a[href]',
        ) || [],
      );
    if (sheet !== 'add') focusables()[0]?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f.at(-1)?.focus();
      } else if (!e.shiftKey && document.activeElement === f.at(-1)) {
        e.preventDefault();
        f[0]?.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [sheet, !!editing, !!detailId]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSheet(null);
        setEditing(null);
        setDetailId(null);
        setConfirmDelete(false);
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  async function act(payload: Record<string, any>, onlineOnly = false) {
    if (mutation.current) return false;
    if (!bundle.current) {
      setMessage('Open online and sign in once before saving.');
      return false;
    }
    if (onlineOnly && (!navigator.onLine || syncError || pending)) {
      setMessage('Sync your pending changes first. Organization needs a connection.');
      return false;
    }
    mutation.current = true;
    try {
      const op: Op = {
        ...payload,
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        type: payload.type,
      };
      await update((current) => {
        apply(projected(current!), op);
        return { ...current!, queue: [...current!.queue, op] };
      });
      void sync();
      return true;
    } catch (e) {
      setMessage((e as Error).message);
      return false;
    } finally {
      mutation.current = false;
    }
  }
  const active = state.focus
    .map((id) => state.items.find((i) => i.id === id))
    .filter(Boolean) as Item[];
  const critical = state.items.filter((i) => i.status === 'critical');
  const inbox = state.items.filter(
    (i) => i.status === 'inbox' || state.captures.some((c) => c.item === i.id && !c.triaged),
  );
  async function download() {
    if (!bundle.current) return;
    try {
      const response = await fetch('/api/shared?backup=1', { cache: 'no-store' });
      if (!response.ok) throw Error('Connect and sign in to include shared data in your backup.');
      const shared = (await response.json()) as { data: SharedData; names: Record<string, string> };
      const exportData = {
        exported_at: new Date().toISOString(),
        schema: 3,
        ...bundle.current,
        shared: shared.data,
        shared_names: shared.names,
        items: state.items.map((i) => ({
          ...i,
          history: state.sessions
            .filter((s) => s.ratings[i.id])
            .map((s) => ({ session_id: s.id, date: s.date, ...s.ratings[i.id] })),
        })),
      };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' }),
      );
      a.download = `two-focus-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function restoreBackup() {
    if (!restore) return;
    if (!(await act({ type: 'restore', snapshot: restore }, true))) return;
    if (restoreShared) {
      try {
        const r = await fetch('/api/shared', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: crypto.randomUUID(),
            type: 'shared-restore',
            data: restoreShared,
          }),
        });
        const d = (await r.json()) as { error?: string };
        if (!r.ok) throw Error(d.error || 'Shared restore failed.');
      } catch (e) {
        setMessage(
          'Personal restore queued; shared data was not restored: ' + (e as Error).message,
        );
        return;
      }
    }
    setRestore(null);
    setRestoreShared(null);
    setMessage('Backup changes saved. Check online saving for pending personal changes.');
  }
  function changeTheme(t: string) {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    localStorage.setItem('two-focus-theme', t);
  }
  function close() {
    setSheet(null);
    setEditing(null);
    setDetailId(null);
    setConfirmDelete(false);
  }
  function openSwap(id: string | null) {
    setReplaceId(id);
    setSheet('swap');
  }
  function openCalendar(day: string) {
    setCalendarDay(day);
    setView('calendar');
  }
  function openPicker(ids = state.focus) {
    setPicked([...ids]);
    setSheet('pick');
  }
  const detail = state.items.find((i) => i.id === detailId);
  const sheetOpen = !!sheet || !!editing || !!detail;
  const drillLists: Record<Status, Item[]> = {
    inbox,
    critical,
    later: oldestFirst(state.items.filter((i) => i.status === 'later')),
    done: state.items.filter((i) => i.status === 'done'),
  };
  const shortDate = (value?: string | null) =>
    !value || !Number.isFinite(Date.parse(value))
      ? 'date unknown'
      : new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <>
      <div className="app" inert={sheetOpen ? true : undefined}>
        <header className="topbar">
          <a
            href="#"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              setView('home');
            }}
            aria-label="Two Focus home"
          >
            <span className="brand-icon">
              <span />
            </span>
            <span>
              TWO FOCUS<span className="brand-small">PICKLEBALL PRACTICE</span>
            </span>
          </a>
          <button
            className="icon-button"
            aria-label={view === 'home' ? 'Open practice menu' : 'Back to Current Focus'}
            onClick={() => setView(view === 'home' ? 'settings' : 'home')}
          >
            {view === 'home' ? <Menu size={23} /> : <X size={23} />}
          </button>
        </header>
        {view === 'home' && (
          <main className="focus-main">
            <div className="quick-wrap">
              <button
                className="quick-add"
                onClick={() => {
                  setText('');
                  setSheet('add');
                }}
              >
                <Plus size={23} />
                <span>Add Notes to Drill</span>
                <span className="quick-arrow">
                  <ArrowUpRight size={20} />
                </span>
              </button>
              <button className="secondary reminders-link" onClick={() => setView('reminders')}>
                Reminders <ArrowUpRight size={20} />
              </button>
            </div>
            <WeekStrip state={state} onOpen={openCalendar} />
            <div className="heading">
              <div className="eyebrow">
                <span className="live-dot" /> YOUR PRACTICE
              </div>
              <h1>
                Current Focus<span className="title-dot">.</span>
              </h1>
              <p className="section-help">Tap a drill to change it.</p>
            </div>
            {active.length > 0 ? (
              <div className="focus-cards">
                {active.map((item, index) => (
                  <article className="focus-card" key={item.id}>
                    <div className="card-top">
                      <span className="focus-number">
                        FOCUS {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="focus-actions">
                        <button onClick={() => openSwap(item.id)}>Change</button>
                        <button
                          aria-label={'Remove ' + item.skill + ' from Current Focus'}
                          onClick={() =>
                            act({
                              type: 'focus',
                              items: state.focus.filter((id) => id !== item.id),
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <button
                      className="focus-change-area"
                      aria-label={'Change focus: ' + item.skill}
                      onClick={() => openSwap(item.id)}
                    >
                      <ChevronDown className="focus-down" size={20} />
                      <h2>{item.skill}</h2>
                      <small className="added-date">
                        {ready ? addedDate(item.created_at) : 'Loading date…'}
                      </small>
                      <div className={'cue ' + (!item.cue ? 'empty-cue' : '')}>
                        <span className="cue-line" />
                        {item.cue || 'Add words to remember in Drill List'}
                      </div>
                    </button>
                    <div className="ratings" role="group" aria-label={'Rate ' + item.skill}>
                      {ranks.map(({ key, label, Icon }) => (
                        <button
                          key={key}
                          className="rating"
                          onClick={async () => {
                            if (
                              await act({
                                type: 'rate-focus',
                                item: item.id,
                                rating: key,
                                date: today(),
                              })
                            )
                              setMessage(
                                key === 'worse' ? 'Moved to Work On Later.' : 'Moved to Done.',
                              );
                          }}
                        >
                          <Icon size={18} strokeWidth={2} />
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="rating-help">
                      Better or Same moves it to Done. Needs More Work sends it back to Work On
                      Later.
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span className="big-two">02</span>
                <h2>Choose what to practice.</h2>
                <p>Select up to two drills from Work On Now.</p>
                <button className="primary" onClick={() => openSwap(null)}>
                  Choose focus drills <ArrowUpRight size={20} />
                </button>
              </div>
            )}
            {active.length === 1 && (
              <button className="secondary add-focus" onClick={() => openSwap(null)}>
                <Plus size={18} /> Add another focus drill
              </button>
            )}
          </main>
        )}
        {view === 'settings' && (
          <main className="maintenance redesigned practice-menu">
            <div className="eyebrow">PRACTICE MENU</div>
            <h1>Your practice.</h1>
            <p className="intro">Where to next?</p>
            <button className="save-chip" onClick={() => sync()} disabled={syncing}>
              <Check size={17} />
              {syncing
                ? 'Saving changes…'
                : pending || syncError
                  ? 'Changes waiting to save'
                  : lastSync
                    ? 'All changes saved · ' +
                      new Date(lastSync).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })
                    : 'Connecting to your account…'}
            </button>
            <button className="focus-menu-card" onClick={() => openPicker()}>
              <span className="round-arrow">
                <ArrowUpRight size={22} />
              </span>
              <h2>Change Current Focus</h2>
              <p>Add, remove, or swap your focus drills at any time.</p>
            </button>
            <div className="overview-grid menu-personal">
              <button
                className="overview-tile"
                onClick={() => {
                  setDrillTab('critical');
                  setView('backlog');
                }}
              >
                <h2>Drill List</h2>
                <p>Your notes. Decide what to practice next.</p>
                <span className="pill outline">Just for you</span>
              </button>
              <button className="overview-tile" onClick={() => setView('reminders')}>
                <h2>Reminders</h2>
                <p>Tips to read before you play.</p>
                <span className="pill outline">Just for you</span>
              </button>
            </div>
            <button className="menu-strategy tinted" onClick={() => setView('strategy')}>
              <span>
                <h2>Strategy</h2>
                <p>Game plans for specific situations.</p>
              </span>
              <span className="pill lime">Shared with partner</span>
            </button>
            <div className="eyebrow menu-settings-label">SETTINGS</div>
            <button className="settings-menu-row" onClick={() => setView('preferences')}>
              <span>
                <h2>Settings &amp; backup</h2>
                <p>Partner access, backup, and appearance.</p>
              </span>
              <ArrowRight size={20} />
            </button>
          </main>
        )}
        {view === 'preferences' && (
          <main className="maintenance redesigned preferences">
            <button className="back-link" onClick={() => setView('settings')}>
              <ChevronLeft size={17} /> Back to practice menu
            </button>
            <div className="eyebrow">SETTINGS</div>
            <h1>Settings &amp; backup.</h1>
            <div className="settings-stack">
              <section className="settings-card sync-panel tinted">
                <div>
                  {syncError || pending ? <CloudOff size={22} /> : <CloudCheck size={22} />}
                  <h3>
                    {pending
                      ? `${pending} change${pending === 1 ? '' : 's'} waiting to save online`
                      : syncError
                        ? 'Online saving needs attention'
                        : syncing
                          ? 'Saving online…'
                          : 'Saved to your private account'}
                  </h3>
                </div>
                <p>
                  {syncError ||
                    (lastSync
                      ? 'Last saved ' + new Date(lastSync).toLocaleString()
                      : 'Connecting to your account…')}
                </p>
                <button className="secondary" onClick={() => sync()} disabled={syncing}>
                  <RefreshCw size={16} className={syncing ? 'spin' : ''} />
                  {syncing ? 'Saving online' : 'Save pending changes online'}
                </button>
                {syncError.includes('Sign in') && (
                  <a className="secondary" href="/signin-with-chatgpt?return_to=/" target="_top">
                    Sign in
                  </a>
                )}
                {pending > 0 && syncError && (
                  <p>
                    Changes remain on this phone until saved online. Download a backup before
                    switching phones.
                  </p>
                )}
              </section>
              <section className="settings-card">
                <h2>Partner access</h2>
                <p className="section-help">
                  Set your display name, allow your partner, or remove their access.
                </p>
                <button className="secondary" onClick={() => setView('partner')}>
                  Manage partner access
                </button>
              </section>
              <section className="settings-card">
                <h2>Backup</h2>
                <p className="section-help">
                  A copy of your drills and reminders, plus the shared plans and notes.
                </p>
                <button className="primary full" onClick={download} disabled={!bundle.current}>
                  <Download size={18} /> Download a backup
                </button>
                <hr />
                <h2>Restore a backup</h2>
                <p className="section-help">
                  Replaces your saved data with a backup you downloaded earlier.
                </p>
                <label className="secondary restore-label">
                  Choose backup file
                  <input
                    className="sr-only"
                    type="file"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      try {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 2000000) throw Error('Backup is too large.');
                        const data = JSON.parse(await file.text());
                        const parsed = readBackup(data, bundle.current?.owner || '', accountOwner);
                        setRestore(parsed.personal);
                        setRestoreShared(parsed.shared);
                      } catch (err) {
                        setMessage((err as Error).message);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
                {restore && (
                  <div className="restore-confirm">
                    <p>
                      Replace your personal data with {restore.items.length} drills,{' '}
                      {restore.sessions.length} history entries, and{' '}
                      {restore.reminders?.length || 0} personal reminders?{' '}
                      {restoreShared
                        ? 'This also replaces shared strategies and notes for both of you.'
                        : 'Shared data is not changed by this older personal-only backup.'}{' '}
                      Download your current data first.
                    </p>
                    <button className="secondary" onClick={download}>
                      Download current data
                    </button>
                    <button className="danger" onClick={restoreBackup}>
                      Replace with backup
                    </button>
                    <button className="secondary" onClick={() => setRestore(null)}>
                      Cancel
                    </button>
                  </div>
                )}
              </section>
              <section className="settings-card">
                <h2>Appearance</h2>
                <p className="section-help">Choose light, dark, or match your phone.</p>
                <div className="segmented">
                  {['system', 'light', 'dark'].map((t) => (
                    <button
                      className={theme === t ? 'active' : ''}
                      onClick={() => changeTheme(t)}
                      key={t}
                    >
                      {t === 'system' ? 'Match phone' : t === 'light' ? 'Light' : 'Dark'}
                    </button>
                  ))}
                </div>
              </section>
              <details className="settings-card install-help">
                <summary>
                  <span>
                    <h2>Take it to the court</h2>
                    <p className="section-help">How to add the app to your iPhone home screen.</p>
                  </span>
                  <span aria-hidden="true">⌄</span>
                </summary>
                <p>
                  On iPhone: open in Safari → Share → Add to Home Screen. Open online once before
                  going offline. Reopen online to save pending changes.
                </p>
              </details>
            </div>
          </main>
        )}
        {view === 'backlog' && (
          <main className="maintenance drill-list-page">
            <button className="back-link" onClick={() => setView('settings')}>
              <ChevronLeft size={17} /> Back to practice menu
            </button>
            <div className="eyebrow">YOUR SAVED DRILLS</div>
            <h1>Drill List.</h1>
            <div className="drill-tabs" role="tablist" aria-label="Drill lists">
              {(['inbox', 'critical', 'later', 'done'] as Status[]).map((status) => (
                <button
                  key={status}
                  id={'drill-tab-' + status}
                  role="tab"
                  aria-selected={drillTab === status}
                  aria-controls="drill-panel"
                  className={drillTab === status ? 'active' : ''}
                  onClick={() => setDrillTab(status)}
                >
                  <b>{drillLists[status].length}</b>
                  <span>{statusLabels[status]}</span>
                </button>
              ))}
            </div>
            <section
              id="drill-panel"
              role="tabpanel"
              aria-labelledby={'drill-tab-' + drillTab}
              className="compact-drills"
            >
              <h2>{statusLabels[drillTab]}</h2>
              <p className="section-help">
                {drillTab === 'later'
                  ? 'Things to practice after the ones in Work On Now. Oldest first.'
                  : statusHelp[drillTab]}
                <br />
                Tap a drill to edit it or see its history.
              </p>
              {!drillLists[drillTab].length ? (
                <p className="empty-list">
                  {drillTab === 'inbox'
                    ? 'No new notes to sort.'
                    : drillTab === 'done'
                      ? 'Drills rated Better or Same will appear here.'
                      : 'No drills in this list yet.'}
                </p>
              ) : (
                <div className="compact-drill-rows">
                  {drillLists[drillTab].map((item) => (
                    <article className="compact-drill-row" key={item.id}>
                      <div className="drill-row-main">
                        <button
                          className="drill-row-open"
                          onClick={() => {
                            setDetailId(item.id);
                            setConfirmDelete(false);
                          }}
                          aria-label={'View ' + item.skill}
                        >
                          <b>{item.skill}</b>
                          <small>
                            {item.cue || 'No cue yet'} · {shortDate(item.created_at)}
                          </small>
                        </button>
                        {(drillTab === 'later' || drillTab === 'done') && (
                          <button
                            className="drill-promote"
                            aria-label={'Move ' + item.skill + ' to Work On Now'}
                            onClick={() =>
                              act({ type: 'status', item: item.id, status: 'critical' }, true)
                            }
                          >
                            <ArrowUp size={20} />
                          </button>
                        )}
                        {drillTab === 'critical' && (
                          <button
                            className="drill-chevron"
                            aria-label={'Open ' + item.skill}
                            onClick={() => {
                              setDetailId(item.id);
                              setConfirmDelete(false);
                            }}
                          >
                            <ChevronRight size={20} />
                          </button>
                        )}
                      </div>
                      {drillTab === 'inbox' && (
                        <div className="compact-triage">
                          {item.status !== 'critical' && item.status !== 'done' ? (
                            <>
                              <button
                                onClick={() =>
                                  act({ type: 'status', item: item.id, status: 'critical' }, true)
                                }
                              >
                                Move to Work On Now
                              </button>
                              <button
                                onClick={() =>
                                  act({ type: 'status', item: item.id, status: 'later' }, true)
                                }
                              >
                                Move to Work On Later
                              </button>
                            </>
                          ) : (
                            <button onClick={() => act({ type: 'triage', item: item.id }, true)}>
                              Keep in {statusLabels[item.status]} <Check size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </main>
        )}
        {view === 'calendar' && (
          <PracticeCalendar state={state} initialDay={calendarDay} onBack={() => setView('home')} />
        )}
        {view === 'reminders' && (
          <PersonalReminders
            reminders={state.reminders || []}
            onBack={() => setView('home')}
            onSave={act}
          />
        )}
        {(view === 'strategy' || view === 'partner') && (
          <SharedWorkspace
            key={view}
            mode={view}
            items={state.items}
            onBack={() => setView(view === 'partner' ? 'preferences' : 'settings')}
            onDrill={(item) => {
              setEditing({ ...item });
              setConfirmDelete(false);
            }}
          />
        )}
      </div>
      {sheetOpen && (
        <div className="modal-backdrop" onClick={close}>
          <section
            className={'sheet' + (detail ? ' drill-detail-sheet' : '')}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="sheet-handle"
              onTouchStart={(e) => {
                if (sheet === 'swap')
                  swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
              }}
              onTouchEnd={(e) => {
                const start = swipeStart.current;
                swipeStart.current = null;
                if (
                  sheet === 'swap' &&
                  start &&
                  e.changedTouches[0].clientY - start.y > 50 &&
                  Math.abs(e.changedTouches[0].clientX - start.x) < 80
                )
                  close();
              }}
            />
            <button className="sheet-close icon-button" aria-label="Close" onClick={close}>
              <X size={22} />
            </button>
            {sheet === 'add' && (
              <>
                <div className="eyebrow">SAVE A DRILL IDEA</div>
                <h2 id="sheet-title">Add Notes to Drill.</h2>
                <p className="section-help">
                  Write one thing to practice. Find it in New Notes in your Drill List.
                </p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await act({ type: 'capture', text })) {
                      setSheet(null);
                      setText('');
                      setMessage('Saved to New Notes in your Drill List.');
                    }
                  }}
                >
                  <label className="sr-only" htmlFor="quick-text">
                    What do you want to practice?
                  </label>
                  <input
                    ref={addField}
                    id="quick-text"
                    maxLength={240}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="e.g. Third shot drops"
                    autoComplete="off"
                    enterKeyHint="done"
                  />
                  <button className="primary full" type="submit" disabled={!text.trim()}>
                    Save note <Plus size={20} />
                  </button>
                </form>
              </>
            )}
            {sheet === 'swap' && (
              <>
                <h2 id="sheet-title">Change this focus</h2>
                <p className="intro">
                  {replaceId ? (
                    <>
                      Replacing{' '}
                      <b>{state.items.find((i) => i.id === replaceId)?.skill || 'this drill'}</b>
                      .{' '}
                    </>
                  ) : null}
                  Pick a drill from Work On Now.
                </p>
                <div className="pick-list swap-list">
                  {critical
                    .filter((i) => !state.focus.includes(i.id))
                    .map((i) => (
                      <button
                        key={i.id}
                        onClick={async () => {
                          if (replaceId && !state.focus.includes(replaceId)) {
                            setMessage('This focus changed. Close this sheet and choose again.');
                            return;
                          }
                          const next = replaceId
                            ? state.focus.map((id) => (id === replaceId ? i.id : id))
                            : [...state.focus, i.id];
                          if (await act({ type: 'focus', items: next })) {
                            close();
                            setMessage('Current Focus updated.');
                          }
                        }}
                      >
                        <span>
                          {i.skill}
                          <small>{i.cue || i.context || 'No cue yet'}</small>
                        </span>
                        <ChevronRight size={20} />
                      </button>
                    ))}
                </div>
                {!critical.some((i) => !state.focus.includes(i.id)) && (
                  <>
                    <p>No other drills in Work On Now yet.</p>
                    <button
                      className="primary full"
                      onClick={() => {
                        close();
                        setDrillTab('critical');
                        setView('backlog');
                      }}
                    >
                      Go to Drill List
                    </button>
                  </>
                )}
                <p className="section-help">
                  The drill you replace stays in Work On Now. Nothing gets rated.
                </p>
                <button className="secondary full" onClick={close}>
                  Cancel
                </button>
              </>
            )}
            {sheet === 'pick' && (
              <>
                <div className="eyebrow">CHOOSE WHAT TO PRACTICE</div>
                <h2 id="sheet-title">Change Current Focus.</h2>
                <p className="intro">
                  {picked.length} of 2 selected. Tap a drill to add or remove it. Each change saves
                  immediately.
                </p>
                {critical.length === 0 && (
                  <p className="notice">Move a drill to Work On Now in your Drill List first.</p>
                )}
                <div className="pick-list">
                  {critical.map((i) => (
                    <button
                      className={picked.includes(i.id) ? 'chosen' : ''}
                      key={i.id}
                      aria-pressed={picked.includes(i.id)}
                      onClick={async () => {
                        const next = picked.includes(i.id)
                          ? picked.filter((id) => id !== i.id)
                          : [...picked, i.id];
                        if (next.length > 2) {
                          setMessage('Two focus slots are selected. Remove one to choose another.');
                          return;
                        }
                        if (await act({ type: 'focus', items: next })) {
                          setPicked(next);
                          setMessage('Current Focus updated.');
                        }
                      }}
                    >
                      <span>
                        {i.skill}
                        <small>{i.cue}</small>
                        <small className="added-date">{addedDate(i.created_at)}</small>
                      </span>
                      <span className="check-circle">
                        {picked.includes(i.id) && <Check size={16} />}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  className="primary full picker-done"
                  onClick={() => {
                    close();
                    setView('home');
                  }}
                >
                  Back to Current Focus <Check size={18} />
                </button>
              </>
            )}
            {detail && (
              <>
                <div className="eyebrow drill-detail-label">
                  {statusLabels[detail.status]} · {addedDate(detail.created_at)}
                </div>
                <h2 id="sheet-title">{detail.skill}</h2>
                <div className="drill-detail-cue">
                  <div className="eyebrow">YOUR CUE</div>
                  <p>{detail.cue || 'No cue yet'}</p>
                </div>
                {detail.times_logged >= 2 &&
                  detail.status !== 'critical' &&
                  detail.status !== 'done' && (
                    <p className="hint">
                      Noted {detail.times_logged} times · Ready to move to Work On Now?
                    </p>
                  )}
                <section className="drill-detail-history">
                  <h3 className="eyebrow">HISTORY</h3>
                  {state.sessions
                    .filter((s) => s.ratings[detail.id])
                    .slice()
                    .reverse()
                    .map((s) => (
                      <div className="drill-history-row" key={s.id}>
                        <div>
                          <span>{s.date}</span>
                          <span
                            className={
                              'pill ' + (s.ratings[detail.id].rating === 'better' ? 'lime' : 'gray')
                            }
                          >
                            {ratingLabels[s.ratings[detail.id].rating]}
                          </span>
                        </div>
                        {s.ratings[detail.id].note && <small>{s.ratings[detail.id].note}</small>}
                      </div>
                    ))}
                  <p className="drill-added-history">{addedDate(detail.created_at)}</p>
                </section>
                <div className="drill-detail-actions">
                  {detail.status !== 'critical' && (
                    <button
                      className="primary full"
                      onClick={async () => {
                        if (
                          await act({ type: 'status', item: detail.id, status: 'critical' }, true)
                        )
                          close();
                      }}
                    >
                      Move to Work On Now
                    </button>
                  )}
                  {detail.status !== 'done' && (
                    <button
                      className="secondary full"
                      onClick={async () => {
                        if (await act({ type: 'status', item: detail.id, status: 'done' }, true))
                          close();
                      }}
                    >
                      Move to Done
                    </button>
                  )}
                  <div className="drill-detail-links">
                    <button
                      className="secondary"
                      onClick={() => {
                        setEditing({ ...detail });
                        setDetailId(null);
                        setConfirmDelete(false);
                      }}
                    >
                      Edit drill
                    </button>
                    <button className="delete-link" onClick={() => setConfirmDelete(true)}>
                      Delete drill
                    </button>
                  </div>
                </div>
                {confirmDelete && (
                  <div className="delete-confirm">
                    <p>Delete this drill? Its past ratings stay in your backup.</p>
                    <button
                      className="danger"
                      onClick={async () => {
                        if (await act({ type: 'delete', item: detail.id }, true)) {
                          close();
                          setMessage('Drill deleted.');
                        }
                      }}
                    >
                      Delete drill
                    </button>
                    <button className="secondary" onClick={() => setConfirmDelete(false)}>
                      Keep drill
                    </button>
                  </div>
                )}
              </>
            )}
            {editing && (
              <>
                <div className="eyebrow">EDIT A SAVED DRILL</div>
                <h2 id="sheet-title">Edit drill.</h2>
                <p className="section-help">
                  Change the drill, your words to remember, or the list it belongs in.
                </p>
                <p className="added-date">{addedDate(editing.created_at)}</p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (
                      await act(
                        {
                          type: 'edit',
                          item: editing.id,
                          skill: editing.skill,
                          cue: editing.cue,
                          status: editing.status,
                        },
                        true,
                      )
                    ) {
                      close();
                      setMessage('Drill saved.');
                    }
                  }}
                >
                  <label htmlFor="skill">What to practice</label>
                  <input
                    id="skill"
                    maxLength={240}
                    value={editing.skill}
                    onChange={(e) => setEditing({ ...editing, skill: e.target.value })}
                  />
                  <label htmlFor="cue">Words to remember while drilling</label>
                  <textarea
                    id="cue"
                    rows={2}
                    maxLength={240}
                    value={editing.cue}
                    onChange={(e) => setEditing({ ...editing, cue: e.target.value })}
                    placeholder="One phrase to remember mid-rally"
                  />
                  {editing.context && <p className="context">{editing.context}</p>}
                  <label htmlFor="status">Move to list</label>
                  <select
                    id="status"
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as Status })}
                  >
                    {(['inbox', 'critical', 'later', 'done'] as Status[]).map((v) => (
                      <option key={v} value={v}>
                        {statusLabels[v]}
                      </option>
                    ))}
                  </select>
                  <button className="primary full">
                    Save changes <Check size={19} />
                  </button>
                </form>
                <section className="history">
                  <h3>Practice history</h3>
                  <p className="section-help">
                    Your past ratings and any notes about that practice.
                  </p>
                  {state.sessions
                    .filter((s) => s.ratings[editing.id])
                    .slice()
                    .reverse()
                    .map((s) => (
                      <div className="history-entry" key={s.id}>
                        <div>
                          <span>{s.date}</span>
                          <b>{ratingLabels[s.ratings[editing.id].rating]}</b>
                        </div>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const form = new FormData(e.currentTarget);
                            if (
                              await act(
                                {
                                  type: 'history-note',
                                  session: s.id,
                                  item: editing.id,
                                  note: String(form.get('note') || ''),
                                },
                                true,
                              )
                            )
                              setMessage('Practice note saved.');
                          }}
                        >
                          <input
                            aria-label={'Practice note for ' + s.date}
                            name="note"
                            maxLength={240}
                            placeholder="Optional one-line practice note"
                            defaultValue={s.ratings[editing.id].note}
                          />
                          <button className="secondary">Save note</button>
                        </form>
                      </div>
                    ))}
                  {!state.sessions.some((s) => s.ratings[editing.id]) && (
                    <p>No ratings yet. Rate this drill from Current Focus after practicing.</p>
                  )}
                </section>
                {confirmDelete ? (
                  <div className="delete-confirm">
                    <p>Delete this drill? Its past ratings stay in your backup.</p>
                    <button
                      className="danger"
                      onClick={async () => {
                        if (await act({ type: 'delete', item: editing.id }, true)) {
                          close();
                          setMessage('Drill deleted.');
                        }
                      }}
                    >
                      Delete drill
                    </button>
                    <button className="secondary" onClick={() => setConfirmDelete(false)}>
                      Keep drill
                    </button>
                  </div>
                ) : (
                  <button className="delete-link" onClick={() => setConfirmDelete(true)}>
                    <Trash2 size={16} /> Delete drill
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
      {!ready && (
        <span className="sr-only" role="status">
          Loading your practice
        </span>
      )}
    </>
  );
}
