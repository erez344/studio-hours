import { db, monthStateKey, type Client, type MonthState, type Rule, type Session } from '../db';
import { currentMonth, monthOf, monthRange, parseISO, shiftMonth, toISO, todayISO } from './dates';
import { rateFor } from './rates';

// ---------------------------------------------------------------------------
// Recurring sessions
// ---------------------------------------------------------------------------
// Rules are expanded into real session rows month by month, the first time a month is shown.
// A generated row is never recreated once it exists (even as canceled/deleted), so manual
// changes always win over the rule.

let queue: Promise<unknown> = Promise.resolve();

export function materialize(month: string): Promise<void> {
  const run = queue.then(() =>
    db.transaction('rw', db.sessions, db.rules, db.clients, async () => {
      const [first, last] = monthRange(month);
      const rules = await db.rules.toArray();
      const clients = new Map((await db.clients.toArray()).map((c) => [c.id!, c]));
      const toAdd: Session[] = [];

      for (const r of rules) {
        const c = clients.get(r.clientId);
        if (!c || c.archived) continue;
        const from = r.from > first ? r.from : first;
        const to = r.until && r.until < last ? r.until : last;
        if (from > to) continue;

        const existing = new Set(
          (await db.sessions.where('ruleId').equals(r.id!).toArray())
            .filter((s) => s.date >= first && s.date <= last)
            .map((s) => s.date),
        );
        const d = parseISO(from);
        while (d.getDay() !== r.weekday) d.setDate(d.getDate() + 1);
        for (; toISO(d) <= to; d.setDate(d.getDate() + 7)) {
          const iso = toISO(d);
          if (existing.has(iso)) continue;
          toAdd.push({
            clientId: r.clientId,
            date: iso,
            start: r.start,
            end: r.end,
            rate: rateFor(c, iso),
            status: 'ok',
            ruleId: r.id!,
            edited: 0,
            note: '',
          });
        }
      }
      if (toAdd.length) await db.sessions.bulkAdd(toAdd);
    }),
  );
  queue = run.catch(() => undefined);
  return run;
}

/** Expand the months the app shows by default. */
export async function materializeAround(...extra: string[]) {
  const months = new Set([currentMonth(), shiftMonth(currentMonth(), 1), ...extra]);
  for (const m of months) await materialize(m);
}

export async function addRule(rule: Omit<Rule, 'id'>) {
  await db.rules.add(rule);
  await materializeAround(monthOf(rule.from));
}

/** Remove a weekly rule. Past sessions stay; future ones that weren't edited by hand go away. */
export async function removeRule(ruleId: number) {
  const today = todayISO();
  await db.transaction('rw', db.rules, db.sessions, async () => {
    await db.rules.delete(ruleId);
    const future = await db.sessions.where('ruleId').equals(ruleId).filter((s) => s.date >= today).toArray();
    await db.sessions.bulkDelete(future.filter((s) => !(s.edited && s.status === 'ok')).map((s) => s.id!));
  });
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export async function saveClient(client: Client, newRules: Omit<Rule, 'id' | 'clientId'>[] = []) {
  if (client.id != null) {
    // Prices of an existing client change only through changeRate() (dated), never here.
    const before = await db.clients.get(client.id);
    await db.clients.put({ ...client, rate: before?.rate ?? client.rate, rateHistory: before?.rateHistory });
    return client.id;
  }
  const id = await db.clients.add(client);
  for (const r of newRules) await db.rules.add({ ...r, clientId: id });
  if (newRules.length) await materializeAround();
  return id;
}

/** Archive keeps history; future generated sessions are removed. */
export async function archiveClient(clientId: number) {
  const today = todayISO();
  await db.transaction('rw', db.clients, db.rules, db.sessions, async () => {
    await db.clients.update(clientId, { archived: 1 });
    const rules = await db.rules.where('clientId').equals(clientId).toArray();
    await db.rules.bulkDelete(rules.map((r) => r.id!));
    const future = await db.sessions.where('clientId').equals(clientId).filter((s) => s.date >= today).toArray();
    await db.sessions.bulkDelete(future.map((s) => s.id!));
  });
}

export async function restoreClient(clientId: number) {
  await db.clients.update(clientId, { archived: 0 });
}

export async function deleteClient(clientId: number) {
  await db.transaction('rw', [db.clients, db.rules, db.sessions, db.months], async () => {
    await db.clients.delete(clientId);
    await db.rules.where('clientId').equals(clientId).delete();
    await db.sessions.where('clientId').equals(clientId).delete();
    await db.months.where('clientId').equals(clientId).delete();
  });
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

/** Removes a session and returns a function that undoes it. */
export async function removeSession(s: Session): Promise<() => Promise<void>> {
  if (s.ruleId != null) {
    await db.sessions.update(s.id!, { status: 'deleted' });
  } else {
    await db.sessions.delete(s.id!);
  }
  return async () => {
    await db.sessions.put(s);
  };
}

// ---------------------------------------------------------------------------
// Billing state
// ---------------------------------------------------------------------------

export async function updateMonthState(clientId: number, month: string, patch: Partial<MonthState>) {
  const key = monthStateKey(clientId, month);
  const prev = await db.months.get(key);
  const next: MonthState = {
    key,
    clientId,
    month,
    invoiceSent: 0,
    paid: 0,
    paidAt: null,
    remindedAt: null,
    ...prev,
    ...patch,
  };
  await db.months.put(next);
}
