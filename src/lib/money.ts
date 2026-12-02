import type { Session } from '../db';
import { toMinutes } from './dates';

export const sessionHours = (s: Pick<Session, 'start' | 'end'>) =>
  Math.max(0, toMinutes(s.end) - toMinutes(s.start)) / 60;

export const sessionAmount = (s: Pick<Session, 'start' | 'end' | 'rate'>) =>
  Math.round(sessionHours(s) * s.rate * 100) / 100;

const moneyFmt = new Intl.NumberFormat('he-IL', {
  style: 'currency',
  currency: 'ILS',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
export const fmtMoney = (n: number) => moneyFmt.format(n);

const hoursFmt = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
export const fmtHours = (h: number) => hoursFmt.format(h);

/** "אימון אחד" / "3 אימונים" */
export const countText = (n: number) => (n === 1 ? 'אימון אחד' : `${n} אימונים`);

/** "שעה" / "1.5 שעות" / "2 שעות" */
export function hoursText(h: number): string {
  if (h === 1) return 'שעה';
  return `${fmtHours(h)} שעות`;
}
