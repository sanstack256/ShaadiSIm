import { createContext, useContext } from 'react';
import type { CharacterId } from '../domain/types';

export type ToastTone = 'info' | 'success' | 'warning';

export interface ToastInput {
  readonly title: string;
  readonly description?: string;
  readonly tone?: ToastTone;
  readonly characterId?: CharacterId;
  readonly durationMs?: number;
}

export interface ToastContextValue {
  notify: (toast: ToastInput) => number;
  dismiss: (id: number) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return context;
}
