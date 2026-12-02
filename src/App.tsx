import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarBlankIcon, HouseIcon, PlusIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { materializeAround } from './lib/actions';
import { currentMonth } from './lib/dates';
import { Clients } from './screens/Clients';
import { Home } from './screens/Home';
import { MonthView } from './screens/MonthView';
import { ClientDetailSheet } from './sheets/ClientDetailSheet';
import { ClientMonthSheet } from './sheets/ClientMonthSheet';
import { ClientSheet } from './sheets/ClientSheet';
import { SessionSheet } from './sheets/SessionSheet';
import { SettingsSheet } from './sheets/SettingsSheet';
import { UIContext, type SheetSpec, type ToastAction, type UI } from './ui';

type Tab = 'home' | 'month' | 'clients';
interface Entry { id: number; spec: SheetSpec; closing: boolean }
interface ToastState { id: number; text: string; action?: ToastAction }

const TABS: { id: Tab; label: string; Icon: typeof HouseIcon }[] = [
  { id: 'home', label: 'בית', Icon: HouseIcon },
  { id: 'month', label: 'חודש', Icon: CalendarBlankIcon },
  { id: 'clients', label: 'לקוחות', Icon: UsersThreeIcon },
];

let seq = 0;

export function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [month, setMonth] = useState(currentMonth());
  const [stack, setStack] = useState<Entry[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Sheets live on the browser history, so the phone's Back gesture closes them.
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const closingIds = useRef(new Set<number>());
  const pendingBacks = useRef(0);

  const closeTop = useCallback(() => {
    const top = [...stackRef.current].reverse().find((e) => !closingIds.current.has(e.id));
    if (!top) return;
    closingIds.current.add(top.id);
    setStack((s) => s.map((e) => (e.id === top.id ? { ...e, closing: true } : e)));
    setTimeout(() => {
      closingIds.current.delete(top.id);
      setStack((s) => s.filter((e) => e.id !== top.id));
    }, 200);
  }, []);

  useEffect(() => {
    const onPop = () => {
      pendingBacks.current = Math.max(0, pendingBacks.current - 1);
      closeTop();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [closeTop]);

  useEffect(() => {
    materializeAround();
  }, []);

  const toastTimer = useRef<number>(undefined);
  const ui = useMemo<UI>(
    () => ({
      open(spec) {
        const id = ++seq;
        setStack((s) => [...s, { id, spec, closing: false }]);
        history.pushState({ sheet: id }, '');
      },
      close() {
        const open = stackRef.current.filter((e) => !closingIds.current.has(e.id)).length;
        if (pendingBacks.current >= open) return;
        pendingBacks.current++;
        history.back();
      },
      toast(text, action) {
        window.clearTimeout(toastTimer.current);
        setToast({ id: ++seq, text, action });
        toastTimer.current = window.setTimeout(() => setToast(null), action ? 5000 : 2600);
      },
      goToMonth(m) {
        setMonth(m);
        setTab('month');
        window.scrollTo(0, 0);
      },
    }),
    [],
  );

  function switchTab(t: Tab) {
    if (t === 'month' && tab !== 'month') setMonth(currentMonth());
    setTab(t);
    window.scrollTo(0, 0);
  }

  function addFromFab() {
    if (tab === 'clients') return ui.open({ type: 'client' });
    // In another month, start the new session on that month's first day.
    const date = tab === 'month' && month !== currentMonth() ? `${month}-01` : undefined;
    ui.open({ type: 'session', date });
  }

  function renderSheet(e: Entry) {
    const common = { closing: e.closing, onClose: ui.close };
    switch (e.spec.type) {
      case 'session':
        return <SessionSheet key={e.id} {...common} session={e.spec.session} date={e.spec.date} clientId={e.spec.clientId} />;
      case 'client':
        return <ClientSheet key={e.id} {...common} client={e.spec.client} />;
      case 'clientDetail':
        return <ClientDetailSheet key={e.id} {...common} clientId={e.spec.clientId} />;
      case 'clientMonth':
        return <ClientMonthSheet key={e.id} {...common} clientId={e.spec.clientId} month={e.spec.month} />;
      case 'settings':
        return <SettingsSheet key={e.id} {...common} />;
    }
  }

  return (
    <UIContext.Provider value={ui}>
      <main className="app">
        {tab === 'home' && <Home />}
        {tab === 'month' && <MonthView month={month} setMonth={setMonth} />}
        {tab === 'clients' && <Clients />}
      </main>

      <button className="fab" onClick={addFromFab}>
        <PlusIcon size={22} weight="bold" />
        {tab === 'clients' ? 'לקוח חדש' : 'אימון חדש'}
      </button>

      <nav className="nav" aria-label="ניווט ראשי">
        <div className="nav-inner">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} className="nav-btn" aria-current={tab === id ? 'page' : undefined} onClick={() => switchTab(id)}>
              <Icon size={26} weight={tab === id ? 'fill' : 'regular'} />
              {label}
            </button>
          ))}
        </div>
      </nav>

      {stack.map(renderSheet)}

      {toast && (
        <div className="toast" role="status" aria-live="polite" key={toast.id}>
          <span>{toast.text}</span>
          {toast.action && (
            <button
              onClick={async () => {
                await toast.action!.run();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </UIContext.Provider>
  );
}
