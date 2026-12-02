// All dates are local calendar strings (YYYY-MM-DD / YYYY-MM) to avoid time-zone drift.

export const pad = (n: number) => String(n).padStart(2, '0');

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const monthOf = (iso: string) => iso.slice(0, 7);
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const currentMonth = () => monthKey(new Date());

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

/** First and last day of a month, inclusive. */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  return [`${month}-01`, toISO(new Date(y, m, 0))];
}

const monthFmt = new Intl.DateTimeFormat('he-IL', { month: 'long' });
export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return monthFmt.format(new Date(y, m - 1, 1));
}
export function monthLabel(month: string): string {
  const year = month.slice(0, 4);
  return new Date().getFullYear() === Number(year) ? monthName(month) : `${monthName(month)} ${year}`;
}

export const WEEKDAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

/** "יום ב׳ 3.11" */
export function dayLabel(iso: string): string {
  const d = parseISO(iso);
  return `יום ${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`;
}

/** "היום" / "מחר" / "יום ב׳ 3.11" */
export function relativeDayLabel(iso: string): string {
  const today = todayISO();
  if (iso === today) return 'היום';
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (iso === toISO(tomorrow)) return 'מחר';
  return dayLabel(iso);
}

export const shortDate = (iso: string) => {
  const d = parseISO(iso);
  return `${d.getDate()}.${d.getMonth() + 1}`;
};

export function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export const daysLeftInMonth = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
};
