'use client';
import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import type { State } from '../lib/model';
import { dateKey, parseDay, lastSeven, dayActivity } from '../lib/calendar';
import { ratingLabels } from '../lib/presentation';
export function useToday() {
  const [day, setDay] = useState('');
  useEffect(() => {
    const refresh = () => setDay(dateKey(new Date()));
    refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return day;
}
function Day({
  day,
  today,
  state,
  onClick,
  selected = false,
}: {
  day: string;
  today: string;
  state: State;
  onClick: () => void;
  selected?: boolean;
}) {
  const a = dayActivity(state, day);
  return (
    <button
      className={
        'calendar-day' +
        (a.ratings.length ? ' practiced' : '') +
        (day === today ? ' today' : '') +
        (selected ? ' selected-day' : '')
      }
      onClick={onClick}
      aria-current={day === today ? 'date' : undefined}
      aria-pressed={selected}
      aria-label={
        parseDay(day).toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }) + `, ${a.ratings.length} ratings, ${a.notes.length} notes`
      }
    >
      <span>{parseDay(day).getDate()}</span>
      {!a.ratings.length && a.notes.length > 0 && <i className="calendar-note-dot" />}
    </button>
  );
}
export function WeekStrip({ state, onOpen }: { state: State; onOpen: (day: string) => void }) {
  const today = useToday();
  if (!today)
    return (
      <section className="week-card" aria-label="Practice calendar">
        Loading your week…
      </section>
    );
  const days = lastSeven(today);
  const count = days.filter((d) => dayActivity(state, d).ratings.length > 0).length;
  return (
    <section className="week-card">
      <div className="week-top">
        <p>
          <b>
            {count} practice {count === 1 ? 'day' : 'days'}
          </b>{' '}
          in the last 7
        </p>
        <button className="secondary" onClick={() => onOpen(today)}>
          <CalendarDays size={18} /> Calendar
        </button>
      </div>
      <div className="week-grid">
        {days.map((d) => (
          <div key={d}>
            <span className="calendar-letter">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'][parseDay(d).getDay()]}
            </span>
            <Day day={d} today={today} state={state} onClick={() => onOpen(d)} />
          </div>
        ))}
      </div>
    </section>
  );
}
export default function PracticeCalendar({
  state,
  initialDay,
  onBack,
}: {
  state: State;
  initialDay: string;
  onBack: () => void;
}) {
  const today = useToday();
  const [selected, setSelected] = useState(initialDay);
  const [month, setMonth] = useState(() => {
    const d = parseDay(initialDay);
    return new Date(d.getFullYear(), d.getMonth(), 1, 12);
  });
  const days = Array.from(
    { length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() },
    (_, i) => dateKey(new Date(month.getFullYear(), month.getMonth(), i + 1, 12)),
  );
  const a = dayActivity(state, selected);
  return (
    <main className="maintenance calendar-page">
      <button className="back-link" onClick={onBack}>
        <ChevronLeft size={17} /> Back to Current Focus
      </button>
      <div className="eyebrow">JUST FOR YOU</div>
      <h1>Calendar.</h1>
      <p className="intro">The days you practiced. Tap a day to see what you worked on.</p>
      <section className="month-card">
        <div className="month-top">
          <button
            className="icon-button"
            aria-label="Previous month"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1, 12))}
          >
            <ChevronLeft />
          </button>
          <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <button
            className="icon-button"
            aria-label="Next month"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1, 12))}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="month-grid">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <span key={'letter' + i} className="calendar-letter">
              {d}
            </span>
          ))}
          {Array.from({ length: month.getDay() }, (_, i) => (
            <span key={'blank' + i} />
          ))}
          {days.map((day) => (
            <Day
              key={day}
              day={day}
              today={today}
              state={state}
              selected={selected === day}
              onClick={() => setSelected(day)}
            />
          ))}
        </div>
      </section>
      <p className="calendar-legend">
        <span>
          <i className="legend-practice" /> Rated a drill
        </span>
        <span>• Added notes</span>
        <span>
          <i className="legend-today" /> Today
        </span>
      </p>
      <section className="calendar-activity" aria-live="polite">
        <h2>
          {parseDay(selected).toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'short',
            day: 'numeric',
          })}
        </h2>
        <p className="section-help">
          {a.ratings.length} {a.ratings.length === 1 ? 'drill' : 'drills'} rated · {a.notes.length}{' '}
          {a.notes.length === 1 ? 'note' : 'notes'} added. View only.
        </p>
        {a.ratings.map((r) => (
          <article className="calendar-entry" key={r.id}>
            <h3>{r.skill}</h3>
            <span className="pill outline">{ratingLabels[r.rating]}</span>
            {r.note && <p>{r.note}</p>}
          </article>
        ))}
        {a.notes.length > 0 && (
          <>
            <h3 className="eyebrow">NOTES ADDED</h3>
            {a.notes.map((n) => (
              <article className="calendar-entry" key={n.id}>
                <p>{n.text}</p>
              </article>
            ))}
          </>
        )}
        {!a.ratings.length && !a.notes.length && (
          <p className="empty-list">No ratings or notes recorded for this day.</p>
        )}
      </section>
    </main>
  );
}
