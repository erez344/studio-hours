import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DownloadSimpleIcon, ShieldCheckIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { Sheet } from '../components/Sheet';
import { db, setSetting } from '../db';
import { exportBackup, importBackup } from '../lib/backup';
import { useUI } from '../ui';

interface Props {
  closing: boolean;
  onClose: () => void;
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function SettingsSheet({ closing, onClose }: Props) {
  const ui = useUI();
  const settings = useLiveQuery(async () => ({
    name: ((await db.settings.get('userName'))?.value as string) ?? '',
    lastBackup: ((await db.settings.get('lastBackup'))?.value as number) ?? 0,
  }));
  const [name, setName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings && name === null) setName(settings.name);
  }, [settings, name]);

  async function doExport() {
    try {
      if (await exportBackup()) ui.toast('הגיבוי נשמר');
    } catch {
      ui.toast('הגיבוי לא הצליח, נסי שוב');
    }
  }

  async function doImport(file: File | undefined) {
    if (!file) return;
    if (!confirm('לשחזר מהגיבוי?\nכל המידע הנוכחי באפליקציה יוחלף בתוכן הקובץ.')) return;
    try {
      await importBackup(file);
      ui.toast('המידע שוחזר מהגיבוי');
      onClose();
    } catch (e) {
      alert((e as Error).message || 'הקובץ לא נקרא');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const last = settings?.lastBackup ? new Date(settings.lastBackup).toLocaleDateString('he-IL') : null;

  return (
    <Sheet title="הגדרות" closing={closing} onClose={onClose}>
      <label className="field">
        <span className="label">השם שלך</span>
        <input
          className="input"
          value={name ?? ''}
          onChange={(e) => {
            setName(e.target.value);
            setSetting('userName', e.target.value.trim());
          }}
          autoComplete="given-name"
        />
        <p className="hint">מופיע בברכה ובסוף הודעות הוואטסאפ.</p>
      </label>

      <div className="note-box">
        <ShieldCheckIcon size={20} weight="fill" />
        <span>
          כל המידע נשמר רק בטלפון הזה. שום דבר לא נשלח לאינטרנט — חוץ מהודעות שאת בוחרת לשלוח בוואטסאפ.
        </span>
      </div>

      <span className="label">גיבוי</span>
      <p className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
        מכיוון שהמידע רק בטלפון, כדאי לשמור גיבוי פעם בחודש (למשל ל־iCloud Drive או לקבצים).
        {last ? ` גיבוי אחרון: ${last}.` : ' עדיין לא נשמר גיבוי.'}
      </p>
      <button className="btn btn-soft btn-block" onClick={doExport}>
        <DownloadSimpleIcon size={20} />
        שמירת גיבוי
      </button>
      <div className="btn-row" style={{ marginBottom: 18 }}>
        <button className="btn btn-quiet" onClick={() => fileRef.current?.click()}>
          <UploadSimpleIcon size={20} />
          שחזור מגיבוי
        </button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => doImport(e.target.files?.[0])} />

      {!isStandalone() && (
        <div className="note-box" style={{ display: 'block' }}>
          <b style={{ color: 'var(--ink)' }}>התקנה במסך הבית</b>
          <br />
          {isIOS()
            ? 'בספארי: לחצי על כפתור השיתוף ואז "הוספה למסך הבית".'
            : 'בכרום: תפריט ⋮ ואז "התקנת אפליקציה" או "הוספה למסך הבית".'}
        </div>
      )}
    </Sheet>
  );
}
