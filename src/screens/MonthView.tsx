import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CaretLeftIcon, CaretRightIcon, PlusIcon } from '@phosphor-icons/react';
import { Dot, SessionRow, StatusChip } from '../components/bits';
import { MonthCalendar } from '../components/MonthCalendar';
import { db, type Session } from '../db';
import { materialize } from '../lib/actions';
import { currentMonth, dayLabel, monthLabel, monthRange, shiftMonth, todayISO } from '../lib/dates';
import { countText, fmtHours, fmtMoney, hoursText } from '../lib/money';
import { bySchedule, summarizeMonth } from '../lib/summary';
import { useUI } from '../ui';

export function MonthView({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const ui = useUI();
  const isCurrent = month === currentMonth();

  useEffect(() => {
    materialize(month);
  }, [month]);

  const data = useLiveQuery(async () => {
    const [first, last] = monthRange(month);
    const [clients, sessions, states] = await Promise.all([
      db.clients.toArray(),
      db.sessions.where('date').between(first, last, true, true).filter((s) => s.status !== 'deleted').toArray(),
      db.months.where('month').equals(month).toArray(),
    ]);
    return { clients, sessions, states };
  }, [month]);

  const summary = data && summarizeMonth(month, data.sessions, data.clients, data.states);
  const clientById = new Map(data?.clients.map((c) => [c.id!, c]));
  const today = todayISO();

  const days = new Map<string, Session[]>();
  for (const s of [...(data?.sessions ?? [])].sort(bySchedule)) {
    const list = days.get(s.date) ?? [];
    list.push(s);
    days.set(s.date, list);
  }

  const due = summary ? summary.amount - summary.paid : 0;

  const [view, setView] = useState<'calendar' | 'list'>(() => {
    try {
      return localStorage.getItem('monthView') === 'list' ? 'list' : 'calendar';
    } catch {
      return 'calendar';
    }
  });
  const changeView = (v: 'calendar' | 'list') => {
    setView(v);
    try {
      localStorage.setItem('monthView', v);
    } catch {
      /* private mode: keep it for this visit only */
    }
  };

  // Selected day: today in the current month, otherwise the month's first day with sessions.
  const [selected, setSelected] = useState<string | null>(null);
  const firstDay = days.keys().next().value ?? `${month}-01`;
  const day = selected?.startsWith(month) ? selected : isCurrent ? today : firstDay;
  const daySessions = days.get(day) ?? [];
  const dayStats = summarizeMonth(month, daySessions, data?.clients ?? [], []);

  return (
    <>
      <div className="month-nav">
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="החודש הקודם">
          <CaretRightIcon size={24} />
        </button>
        <div style={{ flex: 1, textAlign: 'center' }}>
          <h1 className="title">{monthLabel(month)}</h1>
          {!isCurrent && (
            <button className="chip due today-chip" style={{ minHeight: 28 }} onClick={() => setMonth(currentMonth())}>
              חזרה לחודש הנוכחי
            </button>
          )}
        </div>
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="החודש הבא">
          <CaretLeftIcon size={24} />
        </button>
      </div>

      {summary && (
        <div className="totals">
          <div className="total"><b className="num">{fmtMoney(summary.amount)}</b><span>סה״כ</span></div>
          <div className="total"><b className="num">{fmtHours(summary.hours)}</b><span>שעות</span></div>
          <div className="total"><b className="num">{fmtMoney(Math.max(0, due))}</b><span>עוד לא שולם</span></div>
        </div>
      )}

      {summary && summary.byClient.length > 0 && (
        <section className="section">
          <div className="section-head"><h2 className="section-title">לפי לקוח</h2></div>
          <div className="list">
            {summary.byClient.map((r) => (
              <button key={r.client.id} className="row" onClick={() => ui.open({ type: 'clientMonth', clientId: r.client.id!, month })}>
                <Dot color={r.client.color} />
                <div className="row-main">
                  <div className="row-title">{r.client.name}</div>
                  <div className="row-sub">{countText(r.count)} · {hoursText(r.hours)}</div>
                </div>
                <div className="row-end">
                  <span className="amount num">{fmtMoney(r.amount)}</span>
                  <StatusChip status={r.status} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">כל האימונים</h2>
          <div className="seg" role="group" aria-label="תצוגה">
            <button aria-pressed={view === 'calendar'} onClick={() => changeView('calendar')}>לוח</button>
            <button aria-pressed={view === 'list'} onClick={() => changeView('list')}>רשימה</button>
          </div>
        </div>

        {view === 'calendar' && data && (
          <>
            <MonthCalendar
              month={month}
              sessions={data.sessions}
              clients={clientById}
              today={today}
              selected={day}
              onSelect={setSelected}
            />
            <div className="day-panel-head">
              <h3 className={`day-head${day === today ? ' today' : ''}`} style={{ margin: 0 }}>
                {day === today ? `היום · ${dayLabel(day)}` : dayLabel(day)}
              </h3>
              {dayStats.count > 0 && (
                <span className="row-sub num">
                  {hoursText(dayStats.hours)} · {fmtMoney(dayStats.amount)}
                </span>
              )}
            </div>
            {daySessions.length > 0 && (
              <div className="list" style={{ marginBottom: 10 }}>
                {daySessions.map((s) => (
                  <SessionRow key={s.id} session={s} client={clientById.get(s.clientId)} onClick={() => ui.open({ type: 'session', session: s })} />
                ))}
              </div>
            )}
            <button className="btn btn-soft btn-block" onClick={() => ui.open({ type: 'session', date: day })}>
              <PlusIcon size={20} />
              {daySessions.length ? 'עוד אימון ביום הזה' : 'הוספת אימון ביום הזה'}
            </button>
          </>
        )}

        {view === 'list' && days.size === 0 && data && (
          <div className="list"><div className="row muted">אין אימונים בחודש הזה.</div></div>
        )}
        {view === 'list' && [...days].map(([date, list]) => (
          <div key={date}>
            <h3 className={`day-head${date === today ? ' today' : ''}`}>{date === today ? `היום · ${dayLabel(date)}` : dayLabel(date)}</h3>
            <div className="list">
              {list.map((s) => (
                <SessionRow key={s.id} session={s} client={clientById.get(s.clientId)} onClick={() => ui.open({ type: 'session', session: s })} />
              ))}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
