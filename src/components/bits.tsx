import type { Client, Session } from '../db';
import { fmtMoney, hoursText, sessionAmount, sessionHours } from '../lib/money';
import { STATUS_LABEL, type BillStatus } from '../lib/summary';

export function StatusChip({ status }: { status: BillStatus }) {
  if (status === 'open') return null;
  return <span className={`chip ${status}`}>{STATUS_LABEL[status]}</span>;
}

export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} aria-hidden="true" />;
}

export function TimeRange({ start, end }: { start: string; end: string }) {
  return (
    <span className="ltr num">
      {start}–{end}
    </span>
  );
}

/** One session line: time · client · amount. */
export function SessionRow({
  session,
  client,
  sub,
  onClick,
}: {
  session: Session;
  client?: Client;
  sub?: string;
  onClick: () => void;
}) {
  const canceled = session.status === 'canceled';
  return (
    <button className={`row${canceled ? ' canceled' : ''}`} onClick={onClick}>
      <div className="time-col num">
        {session.start}
        <small>{session.end}</small>
      </div>
      <div className="row-main">
        <div className="row-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {client && <Dot color={client.color} />}
          {client?.name ?? 'לקוח שנמחק'}
        </div>
        <div className="row-sub">
          {sub ?? hoursText(sessionHours(session))}
          {session.note ? ` · ${session.note}` : ''}
        </div>
      </div>
      <div className="row-end">
        {canceled ? <span className="chip muted">בוטל</span> : <span className="amount num">{fmtMoney(sessionAmount(session))}</span>}
      </div>
    </button>
  );
}
