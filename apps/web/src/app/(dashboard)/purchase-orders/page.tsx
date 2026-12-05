'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Send } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { useToast } from '@/components/shared/ToastProvider';
import { useAuth } from '@/store/auth';

interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  status: string;
  currency: string;
  totalAmount: number;
  expectedDate: string | null;
  items: Array<{ materialId: string; orderedQty: number; receivedQty: number; unitPrice: number }>;
}

export default function PurchaseOrdersPage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [supplierId, setSupplierId] = useState('sup-apex-motors');
  const [materialId, setMaterialId] = useState('mat-motor');
  const [orderedQty, setOrderedQty] = useState(25);
  const [unitPrice, setUnitPrice] = useState(145);
  const [approveTarget, setApproveTarget] = useState<PurchaseOrder | null>(null);

  const { data: pos, isLoading } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => apiRequest<PurchaseOrder[]>('/purchase-orders'),
  });

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiRequest<Array<{ id: string; code: string; name: string; status: string }>>('/suppliers'),
  });

  const { data: materials } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<Array<{ id: string; sku: string; name: string; standardCost: number }>>('/materials'),
  });

  const createPO = useMutation({
    mutationFn: () =>
      apiRequest('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          plantId: 'plant-detroit',
          supplierId,
          items: [{ materialId, uomId: 'uom-ea', orderedQty, unitPrice }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      pushToast({ title: 'Purchase Order created', variant: 'success' });
      setShowCreate(false);
    },
    onError: (err) => {
      pushToast({
        title: 'Cannot create PO',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const approvePO = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/purchase-orders/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'APPROVED', comments: 'Approved via UI' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      pushToast({ title: 'Purchase Order approved', variant: 'success' });
      setApproveTarget(null);
    },
    onError: (err) => {
      pushToast({
        title: 'Approval blocked',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
      setApproveTarget(null);
    },
  });

  const sendPO = useMutation({
    mutationFn: (id: string) => apiRequest(`/purchase-orders/${id}/send`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      pushToast({ title: 'Purchase Order dispatched to supplier', variant: 'success' });
    },
  });

  const columns: ColumnDef<PurchaseOrder>[] = [
    { key: 'poNumber', header: 'PO #', sortable: true, sortValue: (r) => r.poNumber, render: (r) => <span className="font-mono font-semibold">{r.poNumber}</span> },
    { key: 'supplier', header: 'Supplier', render: (r) => suppliers?.data.find((s) => s.id === r.supplierId)?.name ?? r.supplierId },
    { key: 'amount', header: 'Total', sortable: true, sortValue: (r) => r.totalAmount, render: (r) => `$${r.totalAmount.toLocaleString()}` },
    {
      key: 'progress',
      header: 'Receipt Progress',
      render: (r) => {
        const ordered = r.items.reduce((s, i) => s + i.orderedQty, 0);
        const rec = r.items.reduce((s, i) => s + i.receivedQty, 0);
        return `${rec} / ${ordered}`;
      },
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: 'Workflow',
      render: (r) => (
        <div className="flex gap-2">
          {['DRAFT', 'PENDING_APPROVAL'].includes(r.status) && hasPermission('purchase_orders:approve') && (
            <button
              type="button"
              onClick={() => setApproveTarget(r)}
              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve
            </button>
          )}
          {r.status === 'APPROVED' && hasPermission('purchase_orders:write') && (
            <button
              type="button"
              onClick={() => sendPO.mutate(r.id)}
              className="inline-flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-800"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Purchase Orders</h1>
          <p className="text-sm text-slate-500">Supplier validation, approval limits, and order execution</p>
        </div>
        {hasPermission('purchase_orders:write') && (
          <button
            type="button"
            onClick={() => setShowCreate((s) => !s)}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            <Plus className="h-4 w-4" />
            Create PO
          </button>
        )}
      </div>

      {showCreate && (
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-5">
          <div>
            <label className="text-xs font-semibold text-slate-600">Supplier</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(suppliers?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name} ({s.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Material</label>
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(materials?.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sku}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Quantity</label>
            <input type="number" min={1} value={orderedQty} onChange={(e) => setOrderedQty(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Unit Price ($)</label>
            <input type="number" min={0} step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => createPO.mutate()}
              disabled={createPO.isPending}
              className="w-full rounded-lg bg-sky-700 py-2 text-sm font-semibold text-white hover:bg-sky-800"
            >
              Submit Draft PO
            </button>
          </div>
        </div>
      )}

      <DataTable
        data={pos?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.poNumber.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)}
      />

      <ConfirmDialog
        open={Boolean(approveTarget)}
        title="Approve Purchase Order"
        description={`Confirm approval of ${approveTarget?.poNumber} for $${approveTarget?.totalAmount.toLocaleString()}? Server-side approval limits will be enforced.`}
        confirmLabel="Approve PO"
        loading={approvePO.isPending}
        onConfirm={() => approveTarget && approvePO.mutate(approveTarget.id)}
        onCancel={() => setApproveTarget(null)}
      />
    </div>
  );
}
