import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CaretLeftIcon } from '@phosphor-icons/react';
import { Dot } from '../components/bits';
import { db, type Client, type Rule } from '../db';
import { WEEKDAYS_SHORT, daysLeftInMonth, todayISO } from '../lib/dates';
import { fmtMoney } from '../lib/money';
import { owedByClient } from '../lib/summary';
import { useUI } from '../ui';

function ruleSummary(rules: Rule[]): string {
  if (!rules.length) return 'ללא אימון קבוע';
  return 'קבוע: ' + rules
    .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start))
    .map((r) => `${WEEKDAYS_SHORT[r.weekday]} ${r.start}`)
    .join(' · ');
}

export function Clients() {
  const ui = useUI();
  const [showArchived, setShowArchived] = useState(false);
  const [showOneTime, setShowOneTime] = useState(false);
  const data = useLiveQuery(async () => {
    const [clients, rules, sessions, states] = await Promise.all([
      db.clients.toArray(),
      db.rules.toArray(),
      db.sessions.where('date').belowOrEqual(todayISO()).filter((s) => s.status === 'ok').toArray(),
      db.months.toArray(),
    ]);
    clients.sort((a, b) => a.name.localeCompare(b.name, 'he'));
    return { clients, rules, owed: owedByClient(sessions, clients, states, daysLeftInMonth() <= 2) };
  });
  if (!data) return null;

  const active = data.clients.filter((c) => !c.archived && !c.oneTime);
  const oneTime = data.clients.filter((c) => !c.archived && c.oneTime);
  const archived = data.clients.filter((c) => c.archived);

  const row = (c: Client) => (
    <button key={c.id} className="row" onClick={() => ui.open({ type: 'clientDetail', clientId: c.id! })}>
      <Dot color={c.color} />
      <div className="row-main">
        <div className="row-title">{c.name}</div>
        <div className="row-sub">{c.oneTime ? 'אימון חד פעמי' : ruleSummary(data.rules.filter((r) => r.clientId === c.id))}</div>
      </div>
      <div className="row-end">
        <span className="num"><b>{fmtMoney(c.rate)}</b> <span className="row-sub">לשעה</span></span>
        {data.owed.get(c.id!) ? (
          <span className="chip due num">ממתין {fmtMoney(data.owed.get(c.id!)!)}</span>
        ) : null}
      </div>
      <CaretLeftIcon size={18} className="muted" aria-hidden="true" />
    </button>
  );

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{active.length ? `${active.length} פעילים` : 'עוד אין לקוחות'}</p>
          <h1 className="title">לקוחות</h1>
        </div>
      </header>

      {active.length ? (
        <div className="list">{active.map(row)}</div>
      ) : (
        <div className="list">
          <div className="empty">
            <h2>עוד אין לקוחות</h2>
            <p>כל סטודיו או לקוח מקבל מחיר לשעה, טלפון לוואטסאפ ואימונים קבועים.</p>
            <button className="btn btn-primary btn-block" onClick={() => ui.open({ type: 'client' })}>הוספת לקוח</button>
          </div>
        </div>
      )}

      {oneTime.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">חד פעמיים</h2>
            <button className="link" onClick={() => setShowOneTime((v) => !v)} aria-expanded={showOneTime}>
              {showOneTime ? 'הסתרה' : `הצגה (${oneTime.length})`}
            </button>
          </div>
          {showOneTime && <div className="list">{oneTime.map(row)}</div>}
        </section>
      )}

      {archived.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">ארכיון</h2>
            <button className="link" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
              {showArchived ? 'הסתרה' : `הצגה (${archived.length})`}
            </button>
          </div>
          {showArchived && <div className="list">{archived.map(row)}</div>}
        </section>
      )}
    </>
  );
}
