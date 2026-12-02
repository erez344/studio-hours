import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowCounterClockwiseIcon, PlusIcon, ProhibitIcon, TrashIcon } from '@phosphor-icons/react';
import { Sheet } from '../components/Sheet';
import { Dot } from '../components/bits';
import { db, type Session } from '../db';
import { addRule, materializeAround, removeSession } from '../lib/actions';
import { WEEKDAYS, monthOf, parseISO, toISO, toMinutes, todayISO } from '../lib/dates';
import { fmtMoney, hoursText } from '../lib/money';
import { rateFor } from '../lib/rates';
import { CLIENT_COLORS, useUI } from '../ui';

interface Props {
  session?: Session;
  date?: string;
  clientId?: number;
  closing: boolean;
  onClose: () => void;
}

export function SessionSheet({ session, date: initialDate, clientId: initialClient, closing, onClose }: Props) {
  const ui = useUI();
  // Regular clients only; a one-time place shows up only when editing its own session.
  const clients = useLiveQuery(
    () => db.clients.filter((c) => !c.archived && (!c.oneTime || c.id === session?.clientId)).toArray(),
    [],
  );
  const isNew = !session;
  const [oneOff, setOneOff] = useState(false);
  const [placeName, setPlaceName] = useState('');
  const [placePhone, setPlacePhone] = useState('');

  const [clientId, setClientId] = useState<number | undefined>(session?.clientId ?? initialClient);
  const [date, setDate] = useState(session?.date ?? initialDate ?? todayISO());
  const [start, setStart] = useState(session?.start ?? '');
  const [end, setEnd] = useState(session?.end ?? '');
  const [rate, setRate] = useState(session ? String(session.rate) : '');
  const [note, setNote] = useState(session?.note ?? '');
  const [repeat, setRepeat] = useState(false);
  const [timeTouched, setTimeTouched] = useState(!isNew);
  const [rateTouched, setRateTouched] = useState(!isNew);

  /** Moving a new session to another date picks up the price that applied on that date. */
  async function changeDate(next: string) {
    setDate(next);
    if (rateTouched || clientId == null || !next) return;
    const c = await db.clients.get(clientId);
    if (c) setRate(String(rateFor(c, next)));
  }

  /** Fill price and usual hours from the client the user picked. */
  async function pickClient(id: number, fillTimes: boolean) {
    setOneOff(false);
    setClientId(id);
    const c = await db.clients.get(id);
    if (!c) return;
    setRate(String(rateFor(c, date)));
    setRateTouched(false);
    if (fillTimes) {
      const prev = await db.sessions.where('clientId').equals(id).filter((s) => s.status === 'ok').last();
      setStart(prev?.start ?? '09:00');
      setEnd(prev?.end ?? '10:00');
    }
  }

  function chooseOneOff() {
    setOneOff(true);
    setClientId(undefined);
    setRepeat(false);
    setRate('');
    if (!start) setStart('09:00');
    if (!end) setEnd('10:00');
  }

  // New session: preselect the given client, or the one used most recently.
  // With no regular clients yet, start straight in one-time mode.
  useEffect(() => {
    if (!isNew || !clients || rate || oneOff) return;
    if (clients.length === 0) return chooseOneOff();
    (async () => {
      let id = initialClient;
      if (id == null) {
        const last = await db.sessions.orderBy('id').last();
        id = last && clients.some((c) => c.id === last.clientId) ? last.clientId : clients[0].id!;
      }
      await pickClient(id, true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients]);

  const minutes = start && end ? toMinutes(end) - toMinutes(start) : 0;
  const rateNum = Number(rate);
  const hasWho = oneOff ? placeName.trim() !== '' : clientId != null;
  const valid = hasWho && !!date && minutes > 0 && rate !== '' && rateNum >= 0;
  const hours = Math.max(0, minutes) / 60;

  /** A one-time place is stored as a hidden client, so it still gets a monthly summary and WhatsApp message. */
  async function createOneOffClient(): Promise<number> {
    const used = (await db.clients.toArray()).map((c) => c.color);
    return db.clients.add({
      name: placeName.trim(),
      phone: placePhone.trim(),
      rate: rateNum,
      color: CLIENT_COLORS.find((c) => !used.includes(c)) ?? CLIENT_COLORS[used.length % CLIENT_COLORS.length],
      note: '',
      archived: 0,
      oneTime: 1,
      createdAt: Date.now(),
    });
  }

  async function save() {
    if (!valid) return;
    const who = oneOff ? await createOneOffClient() : clientId!;
    const data = { clientId: who, date, start, end, rate: rateNum, note: note.trim() };
    if (session) {
      await db.sessions.update(session.id!, { ...data, edited: session.ruleId != null ? 1 : 0 });
      ui.toast('השינויים נשמרו');
    } else if (repeat) {
      // Create this week's session by hand (keeps the price typed here), then let the rule cover the rest.
      await db.sessions.add({ ...data, status: 'ok', ruleId: null, edited: 0 });
      const next = parseISO(date);
      next.setDate(next.getDate() + 1);
      await addRule({ clientId: clientId!, weekday: parseISO(date).getDay(), start, end, from: toISO(next), until: null });
      ui.toast(`נוסף אימון קבוע בכל יום ${WEEKDAYS[parseISO(date).getDay()]}`);
    } else {
      await db.sessions.add({ ...data, status: 'ok', ruleId: null, edited: 0 });
      await materializeAround(monthOf(date));
      ui.toast(oneOff ? 'האימון החד פעמי נוסף' : 'האימון נוסף');
    }
    onClose();
  }

  async function toggleCanceled() {
    if (!session) return;
    const next = session.status === 'canceled' ? 'ok' : 'canceled';
    await db.sessions.update(session.id!, { status: next });
    ui.toast(next === 'canceled' ? 'סומן כבוטל — לא ייספר בחישוב' : 'האימון הוחזר');
    onClose();
  }

  async function remove() {
    if (!session) return;
    const undoSession = await removeSession(session);
    // A one-time place with no sessions left has nothing to show, so it goes too.
    const owner = await db.clients.get(session.clientId);
    const orphan = owner?.oneTime && (await db.sessions.where('clientId').equals(owner.id!).count()) === 0;
    if (orphan) await db.clients.delete(owner.id!);
    ui.toast('האימון נמחק', {
      label: 'ביטול',
      run: async () => {
        if (orphan) await db.clients.put(owner);
        await undoSession();
      },
    });
    onClose();
  }

  const weekday = date ? WEEKDAYS[parseISO(date).getDay()] : '';

  return (
    <Sheet
      title={isNew ? 'אימון חדש' : 'עריכת אימון'}
      closing={closing}
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={save} disabled={!valid}>
          {isNew ? 'הוספה' : 'שמירה'}
        </button>
      }
    >
      <div className="field">
        <span className="label">אצל מי</span>
        <div className="chips" role="group" aria-label="לקוח">
          {clients?.map((c) => (
            <button
              key={c.id}
              className="pick"
              aria-pressed={c.id === clientId}
              onClick={() => pickClient(c.id!, isNew && !timeTouched)}
            >
              <Dot color={c.color} />
              {c.name}
            </button>
          ))}
          {isNew && (
            <button className="pick dashed" aria-pressed={oneOff} onClick={chooseOneOff}>
              <PlusIcon size={16} weight="bold" aria-hidden="true" />
              חד פעמי
            </button>
          )}
        </div>
        {isNew && clients?.length === 0 && (
          <p className="hint">
            אין עדיין לקוחות קבועים, אז זה יירשם כאימון חד פעמי.{' '}
            <button className="link" style={{ minHeight: 0, padding: 0, fontSize: 13 }} onClick={() => { onClose(); setTimeout(() => ui.open({ type: 'client' }), 250); }}>
              הוספת לקוח קבוע
            </button>
          </p>
        )}
      </div>

      {oneOff && (
        <div className="panel" style={{ padding: '16px 16px 0' }}>
          <label className="field">
            <span className="label">איפה (שם המקום או הלקוח)</span>
            <input className="input" value={placeName} onChange={(e) => setPlaceName(e.target.value)} placeholder="למשל: סטודיו מורן — החלפה" autoComplete="off" />
          </label>
          <label className="field">
            <span className="label">טלפון לוואטסאפ (לא חובה)</span>
            <input className="input num" type="tel" dir="ltr" style={{ textAlign: 'right' }} value={placePhone} onChange={(e) => setPlacePhone(e.target.value)} placeholder="050-0000000" />
          </label>
          <p className="hint" style={{ marginTop: -8, marginBottom: 16 }}>
            יופיע בסיכומים ובתשלומים, אבל לא ברשימת הלקוחות הקבועים.
          </p>
        </div>
      )}

      <label className="field">
        <span className="label">תאריך</span>
        <input className="input" type="date" value={date} onChange={(e) => changeDate(e.target.value)} required />
      </label>

      <div className="grid-2">
        <label className="field">
          <span className="label">משעה</span>
          <input className="input num" type="time" value={start} onChange={(e) => { setStart(e.target.value); setTimeTouched(true); }} />
        </label>
        <label className="field">
          <span className="label">עד שעה</span>
          <input className="input num" type="time" value={end} onChange={(e) => { setEnd(e.target.value); setTimeTouched(true); }} />
        </label>
      </div>

      <label className="field">
        <span className="label">מחיר לשעה</span>
        <div className="input-wrap">
          <input className="input num" type="number" inputMode="decimal" min="0" step="any" value={rate} onChange={(e) => { setRate(e.target.value); setRateTouched(true); }} />
          <span className="suffix">₪</span>
        </div>
      </label>

      <div className={`calc${valid ? '' : ' bad'}`} aria-live="polite">
        {minutes > 0 ? (
          <>
            <span>{hoursText(hours)}</span>
            <span className="num">{fmtMoney(Math.round(hours * (rateNum || 0) * 100) / 100)}</span>
          </>
        ) : (
          <span>שעת הסיום צריכה להיות אחרי שעת ההתחלה</span>
        )}
      </div>

      <label className="field">
        <span className="label">הערה (לא חובה)</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="למשל: החלפתי מישהי" />
      </label>

      {isNew && !oneOff && (
        <div className="panel">
          <label className="switch-row">
            <span>
              <span style={{ fontWeight: 500 }}>חוזר כל שבוע</span>
              <span className="row-sub" style={{ display: 'block' }}>
                {weekday ? `כל יום ${weekday} באותה שעה` : 'באותו יום ושעה'}
              </span>
            </span>
            <input type="checkbox" className="switch" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          </label>
        </div>
      )}

      {session && (
        <div className="btn-row">
          <button className="btn btn-quiet" onClick={toggleCanceled}>
            {session.status === 'canceled' ? <ArrowCounterClockwiseIcon size={20} /> : <ProhibitIcon size={20} />}
            {session.status === 'canceled' ? 'החזרה' : 'לא התקיים'}
          </button>
          <button className="btn btn-quiet btn-danger" onClick={remove}>
            <TrashIcon size={20} />
            מחיקה
          </button>
        </div>
      )}
      {session?.ruleId != null && <p className="hint">זה אימון קבוע. שינוי כאן משפיע רק על התאריך הזה.</p>}
    </Sheet>
  );
}
