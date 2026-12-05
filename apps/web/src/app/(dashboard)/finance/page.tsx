'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { useToast } from '@/components/shared/ToastProvider';
import { useAuth } from '@/store/auth';

interface SupplierInvoice {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  purchaseOrderId: string;
  amount: number;
  currency: string;
  status: string;
  issuedAt: string;
  dueAt: string;
  paidAt: string | null;
}

export default function FinancePage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [payTarget, setPayTarget] = useState<SupplierInvoice | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['supplier-invoices'],
    queryFn: () => apiRequest<SupplierInvoice[]>('/finance/invoices'),
  });

  const payMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/finance/invoices/${id}/pay`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplier-invoices'] });
      pushToast({ title: 'Invoice marked as PAID', variant: 'success' });
      setPayTarget(null);
    },
    onError: (err) => {
      pushToast({
        title: 'Payment action failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
      setPayTarget(null);
    },
  });

  const columns: ColumnDef<SupplierInvoice>[] = [
    { key: 'num', header: 'Invoice #', sortable: true, sortValue: (r) => r.invoiceNumber, render: (r) => <span className="font-mono font-semibold">{r.invoiceNumber}</span> },
    { key: 'po', header: 'Purchase Order', render: (r) => r.purchaseOrderId },
    { key: 'amount', header: 'Amount', sortable: true, sortValue: (r) => r.amount, render: (r) => `${r.currency} $${r.amount.toLocaleString()}` },
    { key: 'due', header: 'Due Date', render: (r) => new Date(r.dueAt).toLocaleDateString() },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'act',
      header: 'Settlement',
      render: (r) =>
        r.status !== 'PAID' && hasPermission('finance:write') ? (
          <button
            type="button"
            onClick={() => setPayTarget(r)}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Mark Paid
          </button>
        ) : (
          <span className="text-xs text-slate-400">{r.paidAt ? `Paid ${new Date(r.paidAt).toLocaleDateString()}` : '—'}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Finance & Supplier Invoices</h1>
        <p className="text-sm text-slate-500">Three-way PO/receipt invoice verification and payment settlement</p>
      </div>

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.invoiceNumber.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)}
      />

      <ConfirmDialog
        open={Boolean(payTarget)}
        title="Confirm Supplier Payment"
        description={`Authorize settlement of ${payTarget?.invoiceNumber} for $${payTarget?.amount.toLocaleString()} ${payTarget?.currency}?`}
        confirmLabel="Confirm Payment"
        loading={payMutation.isPending}
        onConfirm={() => payTarget && payMutation.mutate(payTarget.id)}
        onCancel={() => setPayTarget(null)}
      />
    </div>
  );
}
