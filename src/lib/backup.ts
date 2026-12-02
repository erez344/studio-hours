import { db, setSetting } from '../db';
import { todayISO } from './dates';

const APP_ID = 'studio-hours';

/**
 * Saves every table to a JSON file. On iPhone this opens the share sheet,
 * so the file can go to Files / iCloud Drive / WhatsApp-to-self.
 * Returns false if the user dismissed the share sheet.
 */
export async function exportBackup(): Promise<boolean> {
  const data = {
    app: APP_ID,
    version: 1,
    exportedAt: new Date().toISOString(),
    clients: await db.clients.toArray(),
    rules: await db.rules.toArray(),
    sessions: await db.sessions.toArray(),
    months: await db.months.toArray(),
    settings: (await db.settings.toArray()).filter((s) => s.key !== 'lastBackup'),
  };
  const name = `hours-backup-${todayISO()}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'גיבוי — השעות שלי' });
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false;
      throw e;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  await setSetting('lastBackup', Date.now());
  return true;
}

/** Replaces all data with the content of a backup file. */
export async function importBackup(file: File): Promise<void> {
  const data = JSON.parse(await file.text());
  if (data?.app !== APP_ID || !Array.isArray(data.clients) || !Array.isArray(data.sessions)) {
    throw new Error('זה לא נראה כמו קובץ גיבוי של האפליקציה.');
  }
  await db.transaction('rw', [db.clients, db.rules, db.sessions, db.months, db.settings], async () => {
    await Promise.all([db.clients.clear(), db.rules.clear(), db.sessions.clear(), db.months.clear(), db.settings.clear()]);
    await db.clients.bulkAdd(data.clients);
    await db.rules.bulkAdd(data.rules ?? []);
    await db.sessions.bulkAdd(data.sessions);
    await db.months.bulkAdd(data.months ?? []);
    await db.settings.bulkAdd(data.settings ?? []);
  });
  await setSetting('lastBackup', Date.now());
}
