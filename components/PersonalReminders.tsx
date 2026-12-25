'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Plus, X } from 'lucide-react';
import { reminderSections, type Reminder, type ReminderSection } from '../lib/model';
import { addedDate, reminderHelp } from '../lib/presentation';
type Draft = { id?: string; text: string; section: ReminderSection; created_at?: string };
type Props = {
  reminders: Reminder[];
  onBack: () => void;
  onSave: (change: Record<string, unknown>) => Promise<boolean>;
};
export default function PersonalReminders({ reminders, onBack, onSave }: Props) {
  const [section, setSection] = useState<ReminderSection | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [confirm, setConfirm] = useState(false),
    [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  function close() {
    setDraft(null);
    setConfirm(false);
  }
  useEffect(() => {
    if (!draft) return;
    const previous = document.activeElement as HTMLElement;
    const root = dialog.current;
    root?.querySelector<HTMLElement>(confirm ? 'button' : 'textarea')?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirm) setConfirm(false);
        else close();
      }
      if (e.key === 'Tab') {
        const all = Array.from(
          root?.querySelectorAll<HTMLElement>('button:not(:disabled),textarea') || [],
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
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [!!draft, confirm]);
  async function save(deleting = false) {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const change = deleting
        ? { type: 'reminder-delete', reminder: draft.id }
        : {
            type: draft.id ? 'reminder-edit' : 'reminder-add',
            reminder: draft.id,
            section: draft.section,
            text: draft.text,
          };
      if (await onSave(change)) close();
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <main className="maintenance redesigned" inert={draft ? true : undefined}>
        <button className="back-link" onClick={() => (section ? setSection(null) : onBack())}>
          <ChevronLeft size={17} /> {section ? 'Back to all reminders' : 'Back to Current Focus'}
        </button>
        <div className="eyebrow">{section ? 'REMINDERS · JUST FOR YOU' : 'JUST FOR YOU'}</div>
        <h1>{section || 'Reminders'}.</h1>
        <p className="intro">
          {section
            ? reminderHelp[section]
            : 'Read these before you play. Tap a section to see yours.'}
        </p>
        {!section ? (
          <div className="overview-grid reminder-grid">
            {reminderSections.map((s) => {
              const count = reminders.filter((r) => r.section === s).length;
              return (
                <button
                  key={s}
                  className={'overview-tile ' + (!count ? 'empty-tile' : '')}
                  onClick={() => setSection(s)}
                >
                  <h2>{s}</h2>
                  <p>{reminderHelp[s]}</p>
                  <div className="tile-foot">
                    {count ? (
                      <span className="pill lime">
                        {count} {count === 1 ? 'reminder' : 'reminders'}
                      </span>
                    ) : (
                      <p>None yet. Tap to add one.</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className="reminder-list">
              {reminders
                .filter((r) => r.section === section)
                .map((r) => (
                  <article className="personal-reminder-card" key={r.id}>
                    <p>{r.text}</p>
                    <div className="reminder-card-foot">
                      <small>{addedDate(r.created_at)}</small>
                      <button
                        className="text-edit"
                        onClick={() => {
                          setDraft({ ...r });
                          setConfirm(false);
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  </article>
                ))}
            </div>
            {!reminders.some((r) => r.section === section) && (
              <p className="empty-list">None yet. Add a tip to remember before playing.</p>
            )}
            <button
              className="primary full add-plan"
              onClick={() => {
                setDraft({ section, text: '' });
                setConfirm(false);
              }}
            >
              <Plus size={20} /> Add reminder
            </button>
          </>
        )}
        <p className="section-help personal-footer">
          Only you can see these. Your partner keeps their own.
        </p>
      </main>
      {draft && (
        <div
          className={'modal-backdrop ' + (confirm ? 'confirmation-backdrop' : '')}
          onClick={() => !saving && close()}
        >
          <section
            className={confirm ? 'reminder-confirm-dialog' : 'sheet reminder-sheet'}
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reminder-title"
            onClick={(e) => e.stopPropagation()}
          >
            {confirm ? (
              <>
                <h2 id="reminder-title">Delete this reminder?</h2>
                <p>
                  “{draft.text}” will be removed from {draft.section}. This cannot be undone.
                </p>
                <div className="confirmation-actions">
                  <button className="secondary" disabled={saving} onClick={() => setConfirm(false)}>
                    Keep it
                  </button>
                  <button className="danger" disabled={saving} onClick={() => save(true)}>
                    Delete
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="sheet-handle" />
                <button className="sheet-close icon-button" aria-label="Close" onClick={close}>
                  <X size={20} />
                </button>
                <h2 id="reminder-title">{draft.id ? 'Edit reminder' : 'Add reminder'}</h2>
                <p className="section-help">
                  In {draft.section}
                  {draft.created_at
                    ? ' · ' + addedDate(draft.created_at)
                    : '. One tip to read before you play.'}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                  }}
                >
                  <label htmlFor="personal-reminder-text">REMINDER</label>
                  <textarea
                    id="personal-reminder-text"
                    rows={3}
                    value={draft.text}
                    onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                  />
                  <button className="primary full" disabled={saving || !draft.text.trim()}>
                    {saving ? 'Saving…' : 'Save reminder'}
                  </button>
                </form>
                {draft.id && (
                  <button
                    className="delete-link"
                    disabled={saving}
                    onClick={() => setConfirm(true)}
                  >
                    Delete reminder
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
