import React from 'react';

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  APPROVED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PASSED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  RELEASED: 'bg-sky-100 text-sky-800 border-sky-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  DELIVERED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  POSTED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PAID: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PROCESSED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  IN_PROGRESS: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  SHIPPED: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  PARTIALLY_RECEIVED: 'bg-amber-100 text-amber-800 border-amber-200',
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-800 border-amber-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  PLANNED: 'bg-slate-100 text-slate-700 border-slate-200',
  READY: 'bg-sky-100 text-sky-800 border-sky-200',
  SENT: 'bg-sky-100 text-sky-800 border-sky-200',
  FAILED: 'bg-red-100 text-red-800 border-red-200',
  QUARANTINED: 'bg-red-100 text-red-800 border-red-200',
  REJECTED: 'bg-red-100 text-red-800 border-red-200',
  INACTIVE: 'bg-slate-200 text-slate-600 border-slate-300',
  CANCELLED: 'bg-slate-200 text-slate-600 border-slate-300',
  ON_HOLD: 'bg-orange-100 text-orange-800 border-orange-200',
  ARCHIVED: 'bg-slate-100 text-slate-500 border-slate-200',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_STYLE[status] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}
