import { createContext, useContext } from 'react';
import type { Client, Session } from './db';

export type SheetSpec =
  | { type: 'session'; session?: Session; date?: string; clientId?: number }
  | { type: 'client'; client?: Client }
  | { type: 'clientDetail'; clientId: number }
  | { type: 'clientMonth'; clientId: number; month: string }
  | { type: 'settings' };

export interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
}

export interface UI {
  open: (spec: SheetSpec) => void;
  close: () => void;
  toast: (text: string, action?: ToastAction) => void;
  goToMonth: (month: string) => void;
}

export const UIContext = createContext<UI | null>(null);

export function useUI(): UI {
  const ui = useContext(UIContext);
  if (!ui) throw new Error('useUI outside provider');
  return ui;
}

/** Soft, readable marker colours for telling studios apart (always shown next to the name). */
export const CLIENT_COLORS = ['#E3A7B3', '#D9BC94', '#A9BFA1', '#BFA8D6', '#EDB98F', '#9DBCCB'];
export const COLOR_NAMES = ['ורוד', 'בז׳', 'ירוק', 'סגול', 'כתום', 'תכלת'];
