import { useLiveQuery } from 'dexie-react-hooks';
import { BellSimpleIcon, CaretLeftIcon, CloudArrowUpIcon, GearSixIcon } from '@phosphor-icons/react';
import { Dot, SessionRow, StatusChip } from '../components/bits';
import { db, getSetting } from '../db';
import { currentMonth, daysLeftInMonth, monthName, monthRange, relativeDayLabel, shiftMonth, todayISO } from '../lib/dates';
import { countText, fmtHours, fmtMoney, hoursText } from '../lib/money';
import { bySchedule, summarizeMonth, type ClientMonthSummary } from '../lib/summary';
import { useUI } from '../ui';

const DAY = 86_400_000;

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'לילה טוב';
  if (h < 12) return 'בוקר טוב';
  if (h < 17) return 'צהריים טובים';
  return 'ערב טוב';
}

export function Home() {
  const ui = useUI();
  const month = currentMonth();

  const data = useLiveQuery(async () => {
    const [first, last] = monthRange(month);
    const today = todayISO();
    const oldest = shiftMonth(month, -3);
    const [clients, sessions, states, upcoming, older, olderStates, name, lastBackup, totalSessions] = await Promise.all([
      db.clients.toArray(),
      db.sessions.where('date').between(first, last, true, true).toArray(),
      db.months.where('month').equals(month).toArray(),
      db.sessions.where('date').aboveOrEqual(today).filter((s) => s.status === 'ok').limit(40).toArray(),
      db.sessions.where('date').between(`${oldest}-01`, first, true, false).filter((s) => s.status === 'ok').toArray(),
      db.months.where('month').between(oldest, month, true, false).toArray(),
      getSetting('userName', ''),
      getSetting('lastBackup', 0),
      db.sessions.count(),
    ]);

    const summary = summarizeMonth(month, sessions, clients, states);

    // Who still owes money: last 3 months, plus this month when it's about to end.
    const owing: ClientMonthSummary[] = [];
    for (let i = 3; i >= 1; i--) {
      const m = shiftMonth(month, -i);
      const s = summarizeMonth(m, older.filter((x) => x.date.startsWith(m)), clients, olderStates.filter((x) => x.month === m));
      owing.push(...s.byClient.filter((r) => r.status !== 'paid' && r.amount > 0));
    }
    const monthEnding = daysLeftInMonth() <= 2;
    if (monthEnding) owing.push(...summary.byClient.filter((r) => r.status !== 'paid' && r.amount > 0));

    const now = new Date();
    const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const next = upcoming
      .filter((s) => s.date > today || s.end > nowTime)
      .sort(bySchedule)
      .slice(0, 3);

    return {
      clients,
      clientById: new Map(clients.map((c) => [c.id!, c])),
      summary,
      owing,
      monthEnding,
      next,
      name,
      needsBackup: totalSessions >= 8 && Date.now() - lastBackup > 30 * DAY,
    };
  }, [month]);

  if (!data) return null;
  const { summary, owing, next, clientById } = data;
  const activeClients = data.clients.filter((c) => !c.archived);

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{greeting()}{data.name ? `, ${data.name}` : ''}</p>
          <h1 className="title">{monthName(month)}</h1>
        </div>
        <button className="icon-btn" onClick={() => ui.open({ type: 'settings' })} aria-label="הגדרות">
          <GearSixIcon size={24} />
        </button>
      </header>

      {activeClients.length === 0 ? (
        <div className="list">
          <div className="empty">
            <h2>ברוכה הבאה</h2>
            <p>מתחילים בהוספת הסטודיו או הלקוח הראשון — עם מחיר לשעה ואימונים קבועים, אם יש.</p>
            <button className="btn btn-primary btn-block" onClick={() => ui.open({ type: 'client' })}>
              הוספת לקוח ראשון
            </button>
          </div>
        </div>
      ) : (
        <>
          <button className="hero" onClick={() => ui.goToMonth(month)}>
            <div className="hero-label">הכנסות עד היום</div>
            <div className="hero-amount num">{fmtMoney(summary.amountSoFar)}</div>
            <div className="hero-sub">
              {summary.amount > summary.amountSoFar
                ? `צפי לכל החודש: ${fmtMoney(summary.amount)}`
                : 'כל אימוני החודש כבר התקיימו'}
            </div>
            <div className="stats">
              <div className="stat"><b className="num">{fmtHours(summary.hoursSoFar)}</b><span>שעות</span></div>
              <div className="stat"><b className="num">{summary.countSoFar}</b><span>אימונים</span></div>
              <div className="stat"><b className="num">{summary.byClient.length}</b><span>לקוחות</span></div>
            </div>
          </button>

          {data.needsBackup && (
            <button className="banner" onClick={() => ui.open({ type: 'settings' })}>
              <span className="banner-icon"><CloudArrowUpIcon size={20} /></span>
              <span className="row-main">
                <span className="row-title" style={{ display: 'block' }}>הגיע הזמן לגיבוי</span>
                <span className="row-sub">המידע שמור רק בטלפון — כדאי לשמור עותק.</span>
              </span>
              <CaretLeftIcon size={18} className="muted" aria-hidden="true" />
            </button>
          )}

          {owing.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <BellSimpleIcon size={18} weight="fill" style={{ color: 'var(--rose)' }} aria-hidden="true" />
                  {data.monthEnding ? 'סוף החודש — זמן לשלוח סיכומים' : 'ממתינים לתשלום'}
                </h2>
              </div>
              <div className="list">
                {owing.map((r) => (
                  <button
                    key={`${r.client.id}-${r.month}`}
                    className="row"
                    onClick={() => ui.open({ type: 'clientMonth', clientId: r.client.id!, month: r.month })}
                  >
                    <Dot color={r.client.color} />
                    <div className="row-main">
                      <div className="row-title">{r.client.name}</div>
                      <div className="row-sub">{monthName(r.month)}</div>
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
              <h2 className="section-title">הבא בתור</h2>
              <button className="link" onClick={() => ui.goToMonth(month)}>כל החודש</button>
            </div>
            {next.length ? (
              <div className="list">
                {next.map((s) => (
                  <SessionRow
                    key={s.id}
                    session={s}
                    client={clientById.get(s.clientId)}
                    sub={relativeDayLabel(s.date)}
                    onClick={() => ui.open({ type: 'session', session: s })}
                  />
                ))}
              </div>
            ) : (
              <div className="list"><div className="row muted">אין אימונים מתוכננים. אפשר להוסיף מהכפתור למטה.</div></div>
            )}
          </section>

          {summary.byClient.length > 0 && (
            <section className="section">
              <div className="section-head"><h2 className="section-title">החודש לפי לקוח</h2></div>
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
        </>
      )}
    </>
  );
}
