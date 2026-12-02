import type { ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CopyIcon, PencilSimpleIcon, WhatsappLogoIcon } from '@phosphor-icons/react';
import { Sheet } from '../components/Sheet';
import { SessionRow, StatusChip } from '../components/bits';
import { db, getSetting, monthStateKey } from '../db';
import { updateMonthState } from '../lib/actions';
import { dayLabel, monthLabel, monthRange, shortDate, todayISO } from '../lib/dates';
import { countText, fmtMoney, hoursText } from '../lib/money';
import { summarizeMonth } from '../lib/summary';
import { billableSessions, buildMessage, whatsappLink } from '../lib/whatsapp';
import { useUI } from '../ui';

interface Props {
  clientId: number;
  month: string;
  closing: boolean;
  onClose: () => void;
}

export function ClientMonthSheet({ clientId, month, closing, onClose }: Props) {
  const ui = useUI();
  const data = useLiveQuery(async () => {
    const [first, last] = monthRange(month);
    const client = await db.clients.get(clientId);
    const sessions = await db.sessions
      .where('date')
      .between(first, last, true, true)
      .filter((s) => s.clientId === clientId && s.status !== 'deleted')
      .toArray();
    const state = await db.months.get(monthStateKey(clientId, month));
    const signature = await getSetting('userName', '');
    return { client, sessions, state, signature };
  }, [clientId, month]);

  if (!data) return <Sheet title=" " closing={closing} onClose={onClose}>{null}</Sheet>;
  const { client, sessions, state, signature } = data;
  if (!client) return <Sheet title="הלקוח לא נמצא" closing={closing} onClose={onClose}>{null}</Sheet>;

  const summary = summarizeMonth(month, sessions, [client], state ? [state] : []);
  const row = summary.byClient[0];
  const billable = billableSessions(sessions);
  const message = buildMessage(client, month, sessions, signature);
  const hasFuture = sessions.some((s) => s.status === 'ok' && s.date > todayISO());

  const toggle = (field: 'invoiceSent' | 'paid') => async (e: ChangeEvent<HTMLInputElement>) => {
    const on = e.target.checked ? 1 : 0;
    await updateMonthState(clientId, month, field === 'paid' ? { paid: on, paidAt: on ? todayISO() : null } : { invoiceSent: on });
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      ui.toast('ההודעה הועתקה');
    } catch {
      ui.toast('לא הצלחתי להעתיק');
    }
  }

  return (
    <Sheet title={client.name} closing={closing} onClose={onClose}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginBottom: 16 }}>
        <div>
          <div className="muted">{monthLabel(month)}</div>
          <div className="big-number num">{fmtMoney(row?.amount ?? 0)}</div>
          <div className="muted">
            {row ? `${countText(row.count)} · ${hoursText(row.hours)}` : 'אין אימונים בחודש הזה'}
          </div>
        </div>
        {row && <StatusChip status={row.status} />}
      </div>

      <div className="panel">
        <label className="switch-row">
          <span>נשלחה חשבונית</span>
          <input type="checkbox" className="switch" checked={!!state?.invoiceSent} onChange={toggle('invoiceSent')} />
        </label>
        <label className="switch-row">
          <span>
            התקבל תשלום
            {state?.paid && state.paidAt ? <span className="row-sub" style={{ display: 'block' }}>ב־{shortDate(state.paidAt)}</span> : null}
          </span>
          <input type="checkbox" className="switch" checked={!!state?.paid} onChange={toggle('paid')} />
        </label>
      </div>

      {billable.length > 0 && (
        <>
          <span className="label">הודעת סיכום</span>
          <pre className="msg-preview" style={{ fontFamily: 'inherit' }}>{message}</pre>
          {hasFuture && <p className="hint" style={{ marginTop: -6, marginBottom: 12 }}>אימונים שעוד לא התקיימו לא נכללים בהודעה.</p>}
          {client.phone ? (
            <a
              className="btn btn-primary btn-block"
              href={whatsappLink(client.phone, message)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => updateMonthState(clientId, month, { remindedAt: todayISO() })}
            >
              <WhatsappLogoIcon size={22} weight="fill" />
              שליחה בוואטסאפ
            </a>
          ) : (
            <button className="btn btn-soft btn-block" onClick={() => ui.open({ type: 'client', client })}>
              <PencilSimpleIcon size={20} />
              הוספת טלפון כדי לשלוח בוואטסאפ
            </button>
          )}
          <div className="btn-row">
            <button className="btn btn-quiet" onClick={copy}>
              <CopyIcon size={20} />
              העתקת ההודעה
            </button>
          </div>
          {state?.remindedAt && <p className="hint">נשלחה הודעה ב־{shortDate(state.remindedAt)}</p>}
        </>
      )}

      <button className="btn btn-quiet btn-block" style={{ marginTop: 18 }} onClick={() => ui.open({ type: 'clientDetail', clientId })}>
        כל ההיסטוריה של {client.name}
      </button>

      {row && (
        <div className="section">
          <div className="section-head"><h3 className="section-title">האימונים בחודש</h3></div>
          <div className="list">
            {row.sessions.map((s) => (
              <SessionRow key={s.id} session={s} sub={dayLabel(s.date)} onClick={() => ui.open({ type: 'session', session: s })} />
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
