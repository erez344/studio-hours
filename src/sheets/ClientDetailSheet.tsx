import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BellSimpleIcon, CaretDownIcon, PencilSimpleIcon, PlusIcon, TagIcon } from '@phosphor-icons/react';
import { Sheet } from '../components/Sheet';
import { StatusChip, TimeRange } from '../components/bits';
import { db, type Session } from '../db';
import { currentMonth, dayLabel, daysLeftInMonth, monthLabel, monthOf, parseISO, toISO, todayISO, WEEKDAYS_SHORT } from '../lib/dates';
import { countText, fmtHours, fmtMoney, sessionAmount, sessionHours } from '../lib/money';
import { SINCE_ALWAYS, changeRate, previewRateChange, rateTimeline } from '../lib/rates';
import { summarizeMonth, type ClientMonthSummary } from '../lib/summary';
import { useUI } from '../ui';

interface Props {
  clientId: number;
  closing: boolean;
  onClose: () => void;
}

const fullDate = (iso: string) => {
  const d = parseISO(iso);
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
};
const dayBefore = (iso: string) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() - 1);
  return toISO(d);
};

export function ClientDetailSheet({ clientId, closing, onClose }: Props) {
  const ui = useUI();
  const data = useLiveQuery(async () => {
    const [client, sessions, states, rules] = await Promise.all([
      db.clients.get(clientId),
      db.sessions.where('clientId').equals(clientId).filter((s) => s.status !== 'deleted').toArray(),
      db.months.where('clientId').equals(clientId).toArray(),
      db.rules.where('clientId').equals(clientId).toArray(),
    ]);
    return { client, sessions, states, rules };
  }, [clientId]);

  const [open, setOpen] = useState<string | null>(null);
  const [editingRate, setEditingRate] = useState(false);
  const [newRate, setNewRate] = useState('');
  const [rateFrom, setRateFrom] = useState(`${currentMonth()}-01`);
  const [preview, setPreview] = useState<{ total: number; past: number } | null>(null);

  useEffect(() => {
    if (!editingRate || !rateFrom) return setPreview(null);
    let alive = true;
    previewRateChange(clientId, rateFrom).then((p) => alive && setPreview(p));
    return () => {
      alive = false;
    };
  }, [editingRate, rateFrom, clientId]);

  if (!data) return <Sheet title=" " closing={closing} onClose={onClose}>{null}</Sheet>;
  const { client, sessions, states, rules } = data;
  if (!client) {
    return (
      <Sheet title="הלקוח הוסר" closing={closing} onClose={onClose}>
        <p className="muted">הלקוח הזה כבר לא קיים.</p>
      </Sheet>
    );
  }

  // ---- history, month by month (future months left out)
  const thisMonth = currentMonth();
  const today = todayISO();
  const byMonth = new Map<string, Session[]>();
  for (const s of sessions) {
    const m = monthOf(s.date);
    if (m > thisMonth) continue;
    const list = byMonth.get(m) ?? [];
    list.push(s);
    byMonth.set(m, list);
  }
  const months: ClientMonthSummary[] = [...byMonth.keys()]
    .sort((a, b) => b.localeCompare(a))
    .map((m) => summarizeMonth(m, byMonth.get(m)!, [client], states.filter((x) => x.month === m)).byClient[0])
    .filter(Boolean);

  const paidTotal = months.filter((r) => r.status === 'paid').reduce((n, r) => n + r.amount, 0);
  const owing = months.filter(
    (r) => r.status !== 'paid' && r.amount > 0 && (r.month < thisMonth || daysLeftInMonth() <= 2),
  );
  const owedTotal = owing.reduce((n, r) => n + r.amount, 0);
  const done = sessions.filter((s) => s.status === 'ok' && s.date <= today);
  const doneHours = done.reduce((n, s) => n + sessionHours(s), 0);

  const timeline = rateTimeline(client);
  const expanded = open ?? months[0]?.month ?? null;
  const rateValid = newRate !== '' && Number(newRate) >= 0 && !!rateFrom;

  async function saveRate() {
    if (!rateValid) return;
    const n = await changeRate(clientId, Number(newRate), rateFrom);
    setEditingRate(false);
    setNewRate('');
    ui.toast(n ? `התעריף עודכן · ${countText(n)} עודכנו` : 'התעריף עודכן');
  }

  const ruleText = rules
    .sort((a, b) => a.weekday - b.weekday)
    .map((r) => `${WEEKDAYS_SHORT[r.weekday]} ${r.start}`)
    .join(' · ');

  return (
    <Sheet
      title={client.name}
      closing={closing}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-quiet" onClick={() => ui.open({ type: 'client', client })}>
            <PencilSimpleIcon size={20} />
            עריכת פרטים
          </button>
          <button className="btn btn-primary" onClick={() => ui.open({ type: 'session', clientId })}>
            <PlusIcon size={20} weight="bold" />
            אימון חדש
          </button>
        </>
      }
    >
      <p className="muted" style={{ margin: '-4px 4px 16px' }}>
        {client.oneTime ? 'אימון חד פעמי' : ruleText ? `קבוע: ${ruleText}` : 'ללא אימון קבוע'}
        {client.phone && <> · <span className="ltr num">{client.phone}</span></>}
      </p>

      <div className="totals" style={{ marginBottom: 8 }}>
        <div className="total"><b className="num">{fmtMoney(paidTotal)}</b><span>שולם סה״כ</span></div>
        <div className="total"><b className="num">{fmtMoney(owedTotal)}</b><span>ממתין לתשלום</span></div>
        <div className="total"><b className="num">{fmtHours(doneHours)}</b><span>שעות ({done.length} אימונים)</span></div>
      </div>

      {owing.length > 0 && (
        <section className="section" style={{ marginTop: 20 }}>
          <div className="section-head">
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <BellSimpleIcon size={18} weight="fill" style={{ color: 'var(--rose)' }} aria-hidden="true" />
              ממתינים לתשלום
            </h3>
          </div>
          <div className="list">
            {owing.map((r) => (
              <button key={r.month} className="row" onClick={() => ui.open({ type: 'clientMonth', clientId, month: r.month })}>
                <div className="row-main">
                  <div className="row-title">{monthLabel(r.month)}</div>
                  <div className="row-sub">{countText(r.count)} · לחצי לשליחת סיכום</div>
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

      {/* ---- price per hour, with dated changes */}
      <section className="section" style={{ marginTop: 20 }}>
        <div className="section-head"><h3 className="section-title">תעריף</h3></div>
        <div className="panel" style={{ padding: 16, marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <span><b className="num" style={{ fontSize: 20 }}>{fmtMoney(client.rate)}</b> <span className="muted">לשעה כרגע</span></span>
            {!editingRate && (
              <button className="link" onClick={() => { setEditingRate(true); setNewRate(String(client.rate)); }}>
                שינוי תעריף
              </button>
            )}
          </div>

          {timeline.length > 1 && (
            <ul className="rate-list">
              {[...timeline].reverse().map((e, i, arr) => {
                const next = arr[i - 1]; // the change that came after this one
                const label =
                  e.from === SINCE_ALWAYS
                    ? `עד ${fullDate(dayBefore(next.from))}`
                    : next
                      ? `${fullDate(e.from)} – ${fullDate(dayBefore(next.from))}`
                      : `מ־${fullDate(e.from)}`;
                return (
                  <li key={e.from}>
                    <TagIcon size={16} aria-hidden="true" />
                    <span className="num">{label}</span>
                    <b className="num">{fmtMoney(e.rate)}</b>
                  </li>
                );
              })}
            </ul>
          )}

          {editingRate && (
            <div style={{ marginTop: 14 }}>
              <div className="grid-2">
                <label className="field">
                  <span className="label">תעריף חדש לשעה</span>
                  <div className="input-wrap">
                    <input className="input num" type="number" inputMode="decimal" min="0" step="any" value={newRate} onChange={(e) => setNewRate(e.target.value)} />
                    <span className="suffix">₪</span>
                  </div>
                </label>
                <label className="field">
                  <span className="label">החל מתאריך</span>
                  <input className="input" type="date" value={rateFrom} onChange={(e) => setRateFrom(e.target.value)} />
                </label>
              </div>
              {preview && (
                <p className="hint" style={{ marginTop: -8, marginBottom: 12 }}>
                  {preview.total === 0
                    ? 'אין עדיין אימונים מהתאריך הזה — התעריף יחול על אימונים חדשים.'
                    : `יעדכן ${countText(preview.total)} מ־${fullDate(rateFrom)}${preview.past === 1 ? ' (אחד מהם כבר התקיים)' : preview.past ? ` (${preview.past} מהם כבר התקיימו)` : ''}. אימונים שהמחיר שלהם שונה ידנית לא ישתנו.`}
                </p>
              )}
              <div className="btn-row" style={{ marginTop: 0 }}>
                <button className="btn btn-quiet" onClick={() => setEditingRate(false)}>ביטול</button>
                <button className="btn btn-soft" onClick={saveRate} disabled={!rateValid}>שמירת התעריף</button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ---- history */}
      <section className="section" style={{ marginTop: 20 }}>
        <div className="section-head"><h3 className="section-title">היסטוריה</h3></div>
        {months.length === 0 && <div className="list"><div className="row muted">עוד אין אימונים.</div></div>}
        {months.map((r) => {
          const isOpen = expanded === r.month;
          return (
            <div key={r.month} className="list" style={{ marginBottom: 10 }}>
              <button className="row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : r.month)}>
                <div className="row-main">
                  <div className="row-title">{monthLabel(r.month)}</div>
                  <div className="row-sub">{countText(r.count)} · {fmtHours(r.hours)} שעות</div>
                </div>
                <div className="row-end">
                  <span className="amount num">{fmtMoney(r.amount)}</span>
                  <StatusChip status={r.status} />
                </div>
                <CaretDownIcon size={18} className="muted" style={{ transform: isOpen ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} aria-hidden="true" />
              </button>
              {isOpen && (
                <>
                  {r.sessions.map((s) => (
                    <button
                      key={s.id}
                      className={`row${s.status === 'canceled' ? ' canceled' : ''}`}
                      onClick={() => ui.open({ type: 'session', session: s })}
                    >
                      <div className="row-main">
                        <div className="row-title">{dayLabel(s.date)}</div>
                        <div className="row-sub"><TimeRange start={s.start} end={s.end} />{s.date > today ? ' · מתוכנן' : ''}</div>
                      </div>
                      <div className="row-end">
                        {s.status === 'canceled'
                          ? <span className="chip muted">בוטל</span>
                          : <span className="amount num">{fmtMoney(sessionAmount(s))}</span>}
                        <span className="row-sub num">{fmtMoney(s.rate)} לשעה</span>
                      </div>
                    </button>
                  ))}
                  <button className="row link" style={{ justifyContent: 'center' }} onClick={() => ui.open({ type: 'clientMonth', clientId, month: r.month })}>
                    סיכום, תשלום ושליחה בוואטסאפ
                  </button>
                </>
              )}
            </div>
          );
        })}
      </section>
    </Sheet>
  );
}
