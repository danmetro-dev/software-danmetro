import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBRL(value: number | null | undefined): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num);
}

export function formatDateBR(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(isoStr: string | null | undefined): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type DueState = 'none' | 'overdue' | 'soon' | 'ok';

export function getDueStatus(dueDate: string | null | undefined, statusCode?: string): {
  state: DueState;
  label: string;
  badgeClass: string;
} {
  if (statusCode && ['FIN', 'CAN', 'EXC'].includes(statusCode)) {
    return { state: 'ok', label: 'Concluída', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (!dueDate) {
    return { state: 'none', label: 'Sem prazo', badgeClass: 'bg-slate-100 text-slate-500 border-slate-200' };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate.slice(0, 10)}T00:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      state: 'overdue',
      label: `Atrasada (${Math.abs(diffDays)}d)`,
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (diffDays <= 2) {
    return {
      state: 'soon',
      label: diffDays === 0 ? 'Vence hoje' : `Vence em ${diffDays}d`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    state: 'ok',
    label: `No prazo (${diffDays}d)`,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}
