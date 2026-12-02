import { db, type Client, type RateEntry } from '../db';
import { todayISO } from './dates';

/** Stands for "since always" in a rate timeline. */
export const SINCE_ALWAYS = '0000-01-01';

/** The client's price changes, oldest first. A client with no history has one price forever. */
export function rateTimeline(c: Pick<Client, 'rate' | 'rateHistory'>): RateEntry[] {
  if (!c.rateHistory?.length) return [{ from: SINCE_ALWAYS, rate: c.rate }];
  return [...c.rateHistory].sort((a, b) => a.from.localeCompare(b.from));
}

/** Price per hour that applies on a given date. */
export function rateFor(c: Pick<Client, 'rate' | 'rateHistory'>, date: string): number {
  const tl = rateTimeline(c);
  let rate = tl[0].rate;
  for (const e of tl) if (e.from <= date) rate = e.rate;
  return rate;
}

/** Sessions on/after `from` that follow the price list (not ones priced by hand). */
async function affectedSessions(client: Client, from: string) {
  const list = await db.sessions
    .where('clientId')
    .equals(client.id!)
    .filter((s) => s.date >= from && s.status !== 'deleted')
    .toArray();
  return list.filter((s) => s.rate === rateFor(client, s.date));
}

/** How many sessions a change would reprice, and how many of those already happened. */
export async function previewRateChange(clientId: number, from: string) {
  const client = await db.clients.get(clientId);
  if (!client) return { total: 0, past: 0 };
  const list = await affectedSessions(client, from);
  const today = todayISO();
  return { total: list.length, past: list.filter((s) => s.date <= today).length };
}

/**
 * "From 1.10 the price is 120": adds a dated price and reprices every session from that
 * date on that followed the old price list. Sessions priced by hand keep their price.
 */
export async function changeRate(clientId: number, rate: number, from: string): Promise<number> {
  return db.transaction('rw', db.clients, db.sessions, async () => {
    const client = await db.clients.get(clientId);
    if (!client) return 0;
    const affected = await affectedSessions(client, from);

    const history = rateTimeline(client).filter((e) => e.from < from);
    history.push({ from, rate });
    const updated: Client = { ...client, rateHistory: history };
    updated.rate = rateFor(updated, todayISO());
    await db.clients.put(updated);

    await db.sessions.bulkUpdate(affected.map((s) => ({ key: s.id!, changes: { rate } })));
    return affected.length;
  });
}
