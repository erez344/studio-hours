import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArchiveIcon, ArrowCounterClockwiseIcon, PlusIcon, RepeatIcon, TrashIcon, UserPlusIcon } from '@phosphor-icons/react';
import { Sheet } from '../components/Sheet';
import { TimeRange } from '../components/bits';
import { db, type Client, type Rule } from '../db';
import { addRule, archiveClient, deleteClient, removeRule, restoreClient, saveClient } from '../lib/actions';
import { WEEKDAYS, WEEKDAYS_SHORT, toMinutes, todayISO } from '../lib/dates';
import { CLIENT_COLORS, COLOR_NAMES, useUI } from '../ui';

type DraftRule = Omit<Rule, 'id' | 'clientId'>;

interface Props {
  client?: Client;
  closing: boolean;
  onClose: () => void;
}

export function ClientSheet({ client, closing, onClose }: Props) {
  const ui = useUI();
  const isNew = !client;
  const usedColors = useLiveQuery(() => db.clients.toArray().then((cs) => cs.map((c) => c.color)), []);

  const [name, setName] = useState(client?.name ?? '');
  const [phone, setPhone] = useState(client?.phone ?? '');
  const [rate, setRate] = useState(client ? String(client.rate) : '');
  const [color, setColor] = useState(client?.color ?? '');
  const [note, setNote] = useState(client?.note ?? '');

  const savedRules = useLiveQuery(
    () => (client ? db.rules.where('clientId').equals(client.id!).toArray() : Promise.resolve([] as Rule[])),
    [client?.id],
  );
  const [draftRules, setDraftRules] = useState<DraftRule[]>([]);
  const [adding, setAdding] = useState(false);
  const [ruleDay, setRuleDay] = useState(new Date().getDay());
  const [ruleStart, setRuleStart] = useState('09:00');
  const [ruleEnd, setRuleEnd] = useState('10:00');

  const pickedColor = color || CLIENT_COLORS.find((c) => !usedColors?.includes(c)) || CLIENT_COLORS[0];
  const valid = name.trim() !== '' && rate !== '' && Number(rate) >= 0;
  const ruleValid = toMinutes(ruleEnd) > toMinutes(ruleStart);

  async function save() {
    if (!valid) return;
    const data: Client = {
      ...(client ?? { archived: 0, createdAt: Date.now() }),
      name: name.trim(),
      phone: phone.trim(),
      rate: Number(rate),
      color: pickedColor,
      note: note.trim(),
    } as Client;
    await saveClient(data, draftRules);
    ui.toast(isNew ? 'הלקוח נוסף' : 'הפרטים נשמרו');
    onClose();
  }

  async function confirmRule() {
    if (!ruleValid) return;
    const rule: DraftRule = { weekday: ruleDay, start: ruleStart, end: ruleEnd, from: todayISO(), until: null };
    if (client) {
      await addRule({ ...rule, clientId: client.id! });
      ui.toast(`נוסף אימון קבוע בכל יום ${WEEKDAYS[ruleDay]}`);
    } else {
      setDraftRules((r) => [...r, rule]);
    }
    setAdding(false);
  }

  async function dropRule(index: number, rule: Rule | DraftRule) {
    if ('id' in rule && rule.id != null) {
      if (!confirm(`להפסיק את האימון הקבוע ביום ${WEEKDAYS[rule.weekday]}?\nאימונים שכבר היו יישארו, העתידיים יימחקו.`)) return;
      await removeRule(rule.id);
      ui.toast('האימון הקבוע הוסר');
    } else {
      setDraftRules((r) => r.filter((_, i) => i !== index));
    }
  }

  async function archiveOrDelete() {
    if (!client) return;
    const hasHistory = (await db.sessions.where('clientId').equals(client.id!).count()) > 0;
    if (hasHistory) {
      if (!confirm(`להעביר את "${client.name}" לארכיון?\nההיסטוריה נשמרת, ואימונים עתידיים יימחקו.`)) return;
      await archiveClient(client.id!);
      ui.toast('הלקוח הועבר לארכיון', { label: 'ביטול', run: () => restoreClient(client.id!) });
    } else {
      if (!confirm(`למחוק את "${client.name}"?`)) return;
      await deleteClient(client.id!);
      ui.toast('הלקוח נמחק');
    }
    onClose();
  }

  const rules: (Rule | DraftRule)[] = [...(savedRules ?? []), ...draftRules];

  return (
    <Sheet
      title={isNew ? 'לקוח חדש' : client.name}
      closing={closing}
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={save} disabled={!valid}>
          {isNew ? 'הוספה' : 'שמירה'}
        </button>
      }
    >
      <label className="field">
        <span className="label">שם הסטודיו / הלקוח</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>

      {/* An existing client's price changes with a date, from the client page ("שינוי תעריף"). */}
      <div className={isNew ? 'grid-2' : undefined}>
        {isNew && (
          <label className="field">
            <span className="label">מחיר לשעה</span>
            <div className="input-wrap">
              <input className="input num" type="number" inputMode="decimal" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} />
              <span className="suffix">₪</span>
            </div>
          </label>
        )}
        <label className="field">
          <span className="label">טלפון לוואטסאפ</span>
          <input className="input num" type="tel" dir="ltr" style={{ textAlign: 'right' }} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="050-0000000" autoComplete="tel" />
        </label>
      </div>

      <div className="field">
        <span className="label">צבע</span>
        <div className="chips" role="group" aria-label="צבע">
          {CLIENT_COLORS.map((c, i) => (
            <button key={c} className="swatch" style={{ background: c }} aria-pressed={c === pickedColor} aria-label={COLOR_NAMES[i]} onClick={() => setColor(c)} />
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">אימונים קבועים</span>
        {rules.length > 0 && (
          <div className="list" style={{ marginBottom: 10 }}>
            {rules.map((r, i) => (
              <div className="row" key={'id' in r && r.id != null ? `r${r.id}` : `d${i}`}>
                <RepeatIcon size={20} className="muted" aria-hidden="true" />
                <div className="row-main">
                  <div className="row-title">כל יום {WEEKDAYS[r.weekday]}</div>
                  <div className="row-sub"><TimeRange start={r.start} end={r.end} /></div>
                </div>
                <button className="icon-btn" onClick={() => dropRule(i, r)} aria-label={`הסרת האימון הקבוע ביום ${WEEKDAYS[r.weekday]}`}>
                  <TrashIcon size={20} />
                </button>
              </div>
            ))}
          </div>
        )}

        {adding ? (
          <div className="panel" style={{ padding: 16 }}>
            <span className="label">באיזה יום</span>
            <div className="chips" role="group" aria-label="יום בשבוע" style={{ marginBottom: 14 }}>
              {WEEKDAYS_SHORT.map((d, i) => (
                <button key={i} className="pick round" aria-pressed={i === ruleDay} aria-label={WEEKDAYS[i]} onClick={() => setRuleDay(i)}>
                  {d}
                </button>
              ))}
            </div>
            <div className="grid-2">
              <label className="field">
                <span className="label">משעה</span>
                <input className="input num" type="time" value={ruleStart} onChange={(e) => setRuleStart(e.target.value)} />
              </label>
              <label className="field">
                <span className="label">עד שעה</span>
                <input className="input num" type="time" value={ruleEnd} onChange={(e) => setRuleEnd(e.target.value)} />
              </label>
            </div>
            <div className="btn-row" style={{ marginTop: 0 }}>
              <button className="btn btn-quiet" onClick={() => setAdding(false)}>ביטול</button>
              <button className="btn btn-soft" onClick={confirmRule} disabled={!ruleValid}>אישור</button>
            </div>
          </div>
        ) : (
          <button className="btn btn-soft btn-block" onClick={() => setAdding(true)}>
            <PlusIcon size={20} />
            הוספת אימון קבוע
          </button>
        )}
        <p className="hint">אימון קבוע נרשם אוטומטית בכל שבוע. אפשר תמיד לבטל או לשנות תאריך בודד.</p>
      </div>

      <label className="field">
        <span className="label">הערות (לא חובה)</span>
        <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </label>

      {client?.oneTime ? (
        <button
          className="btn btn-soft btn-block"
          style={{ marginBottom: 10 }}
          onClick={async () => {
            await db.clients.update(client.id!, { oneTime: 0 });
            ui.toast('עכשיו זה לקוח קבוע');
            onClose();
          }}
        >
          <UserPlusIcon size={20} />
          הפיכה ללקוח קבוע
        </button>
      ) : null}

      {client && (
        client.archived ? (
          <button className="btn btn-quiet btn-block" onClick={async () => { await restoreClient(client.id!); ui.toast('הלקוח הוחזר'); onClose(); }}>
            <ArrowCounterClockwiseIcon size={20} />
            החזרה מהארכיון
          </button>
        ) : (
          <button className="btn btn-danger btn-block" onClick={archiveOrDelete}>
            <ArchiveIcon size={20} />
            הסרת הלקוח
          </button>
        )
      )}
    </Sheet>
  );
}
