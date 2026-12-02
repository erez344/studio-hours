import type { Client, Session } from '../db';
import { dayLabel, monthName, todayISO } from './dates';
import { fmtHours, fmtMoney, sessionAmount, sessionHours } from './money';
import { bySchedule } from './summary';

/** Sessions that already happened (future ones in the current month are left out). */
export function billableSessions(sessions: Session[]): Session[] {
  const today = todayISO();
  return sessions.filter((s) => s.status === 'ok' && s.date <= today).sort(bySchedule);
}

export function buildMessage(client: Client, month: string, sessions: Session[], signature: string): string {
  const list = billableSessions(sessions);
  const hours = list.reduce((n, s) => n + sessionHours(s), 0);
  const amount = list.reduce((n, s) => n + sessionAmount(s), 0);
  // ASCII hyphen on purpose: digits joined by "-" stay left-to-right inside Hebrew text.
  const lines = list.map((s) => `• ${dayLabel(s.date)} · ${s.start}-${s.end}`);

  return [
    `היי ${client.name},`,
    `סיכום אימונים לחודש ${monthName(month)}:`,
    '',
    ...lines,
    '',
    `סה״כ: ${list.length === 1 ? 'אימון אחד' : `${list.length} אימונים`} · ${hours === 1 ? 'שעה' : `${fmtHours(hours)} שעות`}`,
    `לתשלום: ${fmtMoney(amount)}`,
    '',
    'אשמח להעברה, תודה!',
    signature.trim(),
  ]
    .join('\n')
    .trim();
}

/** Israeli local numbers (05x…) become international (9725x…). */
export function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = '972' + digits.slice(1);
  return digits;
}

export function whatsappLink(phone: string, text: string): string {
  const number = normalizePhone(phone);
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
