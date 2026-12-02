import type { Client, Session } from '../db';
import { WEEKDAYS_SHORT, dayLabel, monthRange, parseISO, pad } from '../lib/dates';
import { countText } from '../lib/money';

interface Props {
  month: string;
  sessions: Session[];
  clients: Map<number, Client>;
  today: string;
  selected: string | null;
  onSelect: (iso: string) => void;
}

const MAX_DOTS = 3;

/** Month grid, Sunday first (in RTL Sunday sits on the right, as in an Israeli calendar). */
export function MonthCalendar({ month, sessions, clients, today, selected, onSelect }: Props) {
  const [first, last] = monthRange(month);
  const lead = parseISO(first).getDay();
  const daysInMonth = parseISO(last).getDate();

  const byDay = new Map<string, Session[]>();
  for (const s of sessions) {
    const list = byDay.get(s.date) ?? [];
    list.push(s);
    byDay.set(s.date, list);
  }

  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`),
  ];

  return (
    <div className="cal">
      <div className="cal-head" aria-hidden="true">
        {WEEKDAYS_SHORT.map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="cal-grid">
        {cells.map((iso, i) => {
          if (!iso) return <span key={`b${i}`} />;
          const list = byDay.get(iso) ?? [];
          const active = list.filter((s) => s.status === 'ok');
          const classes = ['cal-day'];
          if (iso === today) classes.push('today');
          if (active.length) classes.push('has');
          if (iso < today) classes.push('past');
          return (
            <button
              key={iso}
              className={classes.join(' ')}
              aria-pressed={iso === selected}
              aria-label={`${dayLabel(iso)}${active.length ? `, ${countText(active.length)}` : ''}`}
              onClick={() => onSelect(iso)}
            >
              <span className="cal-n num">{Number(iso.slice(8))}</span>
              <span className="cal-dots" aria-hidden="true">
                {list.slice(0, MAX_DOTS).map((s) => (
                  <i
                    key={s.id}
                    className={s.status === 'canceled' ? 'off' : ''}
                    style={{ ['--c' as string]: clients.get(s.clientId)?.color ?? 'var(--ink-2)' }}
                  />
                ))}
                {list.length > MAX_DOTS && <b>+</b>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
