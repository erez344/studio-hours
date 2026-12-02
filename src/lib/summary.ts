import type { Client, MonthState, Session } from '../db';
import { currentMonth, todayISO } from './dates';
import { sessionAmount, sessionHours } from './money';

export type BillStatus = 'paid' | 'sent' | 'due' | 'open';

export interface ClientMonthSummary {
  client: Client;
  month: string;
  sessions: Session[]; // ok + canceled, sorted
  count: number; // ok only
  hours: number;
  amount: number;
  amountSoFar: number;
  state?: MonthState;
  status: BillStatus;
}

export interface MonthSummary {
  amount: number;
  amountSoFar: number;
  hours: number;
  hoursSoFar: number;
  count: number;
  countSoFar: number;
  paid: number;
  byClient: ClientMonthSummary[];
}

export const bySchedule = (a: Session, b: Session) =>
  a.date === b.date ? a.start.localeCompare(b.start) : a.date.localeCompare(b.date);

export function billStatus(month: string, state: MonthState | undefined, amount: number): BillStatus {
  if (state?.paid) return 'paid';
  if (state?.invoiceSent) return 'sent';
  if (amount > 0 && month < currentMonth()) return 'due';
  return 'open';
}

export function summarizeMonth(
  month: string,
  sessions: Session[],
  clients: Client[],
  states: MonthState[],
): MonthSummary {
  const today = todayISO();
  const stateByClient = new Map(states.map((s) => [s.clientId, s]));
  const groups = new Map<number, Session[]>();
  for (const s of sessions) {
    if (s.status === 'deleted') continue;
    const list = groups.get(s.clientId) ?? [];
    list.push(s);
    groups.set(s.clientId, list);
  }

  const total: MonthSummary = {
    amount: 0, amountSoFar: 0, hours: 0, hoursSoFar: 0, count: 0, countSoFar: 0, paid: 0, byClient: [],
  };

  for (const client of clients) {
    const list = groups.get(client.id!);
    if (!list) continue;
    list.sort(bySchedule);
    const row: ClientMonthSummary = {
      client, month, sessions: list, count: 0, hours: 0, amount: 0, amountSoFar: 0,
      state: stateByClient.get(client.id!), status: 'open',
    };
    for (const s of list) {
      if (s.status !== 'ok') continue;
      const h = sessionHours(s);
      const a = sessionAmount(s);
      row.count++;
      row.hours += h;
      row.amount += a;
      total.count++;
      total.hours += h;
      total.amount += a;
      if (s.date <= today) {
        row.amountSoFar += a;
        total.amountSoFar += a;
        total.hoursSoFar += h;
        total.countSoFar++;
      }
    }
    row.status = billStatus(month, row.state, row.amount);
    if (row.status === 'paid') total.paid += row.amount;
    total.byClient.push(row);
  }
  total.byClient.sort((a, b) => b.amount - a.amount);
  return total;
}

/**
 * Unpaid amounts per client: every past month not marked paid,
 * plus the current month in its last days (time to send summaries).
 */
export function owedByClient(sessions: Session[], clients: Client[], states: MonthState[], monthEnding: boolean) {
  const now = currentMonth();
  const months = new Set(sessions.map((s) => s.date.slice(0, 7)).filter((m) => m < now || (m === now && monthEnding)));
  const owed = new Map<number, number>();
  for (const m of months) {
    const s = summarizeMonth(m, sessions.filter((x) => x.date.startsWith(m)), clients, states.filter((x) => x.month === m));
    for (const r of s.byClient) {
      if (r.status === 'paid' || r.amount <= 0) continue;
      owed.set(r.client.id!, (owed.get(r.client.id!) ?? 0) + r.amount);
    }
  }
  return owed;
}

export const STATUS_LABEL: Record<BillStatus, string> = {
  paid: 'שולם',
  sent: 'נשלחה חשבונית',
  due: 'ממתין לתשלום',
  open: 'פתוח',
};
