'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface GoodsReceipt {
  id: string;
  receiptNumber: string;
  purchaseOrderId: string;
  warehouseId: string;
  status: string;
  postedAt: string | null;
  items: Array<{ lotNumber: string; acceptedQty: number; rejectedQty: number }>;
}

export default function GoodsReceiptsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [poId, setPoId] = useState('po-1002');
  const [lotNumber, setLotNumber] = useState('LOT-RCV-2026');
  const [acceptedQty, setAcceptedQty] = useState(20);
  const [rejectedQty, setRejectedQty] = useState(0);

  const { data: receipts, isLoading } = useQuery({
    queryKey: ['goods-receipts'],
    queryFn: () => apiRequest<GoodsReceipt[]>('/goods-receipts'),
  });

  const { data: pos } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () =>
      apiRequest<Array<{ id: string; poNumber: string; status: string; items: Array<{ id: string; materialId: string }> }>>(
        '/purchase-orders',
      ),
  });

  const createGRN = useMutation({
    mutationFn: () => {
      const po = pos?.data.find((p) => p.id === poId);
      const firstItem = po?.items[0];
      if (!firstItem) throw new Error('Selected PO has no items');
      return apiRequest('/goods-receipts', {
        method: 'POST',
        body: JSON.stringify({
          purchaseOrderId: poId,
          warehouseId: 'wh-detroit-main',
          items: [{ poItemId: firstItem.id, lotNumber, acceptedQty, rejectedQty }],
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['goods-receipts'] });
      pushToast({ title: 'Goods Receipt created in DRAFT', variant: 'success' });
      setShowCreate(false);
    },
    onError: (err) => {
      pushToast({
        title: 'Goods Receipt validation error',
        description: err instanceof ApiClientError ? err.message : (err as Error).message,
        variant: 'error',
      });
    },
  });

  const postGRN = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/goods-receipts/${id}/post`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-post-${id}` },
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['goods-receipts'] });
      qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: 'Receipt posted to inventory ledger', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Posting failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const columns: ColumnDef<GoodsReceipt>[] = [
    { key: 'num', header: 'Receipt #', sortable: true, sortValue: (r) => r.receiptNumber, render: (r) => <span className="font-mono font-semibold">{r.receiptNumber}</span> },
    { key: 'po', header: 'PO ID', render: (r) => r.purchaseOrderId },
    { key: 'items', header: 'Lots & Qty', render: (r) => r.items.map((i) => `${i.lotNumber}: +${i.acceptedQty} acc / ${i.rejectedQty} rej`).join(', ') },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        r.status === 'DRAFT' ? (
          <button
            type="button"
            onClick={() => postGRN.mutate(r.id)}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <CheckCircle className="h-3.5 w-3.5" />
            Post to Ledger
          </button>
        ) : (
          <span className="text-xs text-slate-400">Posted</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Goods Receipts</h1>
          <p className="text-sm text-slate-500">Idempotent receiving, lot capture, rejection tracking & PO reconciliation</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
        >
          <Plus className="h-4 w-4" />
          Receive Goods
        </button>
      </div>

      {showCreate && (
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-5">
          <div>
            <label className="text-xs font-semibold text-slate-600">Purchase Order</label>
            <select value={poId} onChange={(e) => setPoId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(pos?.data ?? [])
                .filter((p) => ['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(p.status))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.poNumber} ({p.status})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Lot Number</label>
            <input value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Accepted Qty</label>
            <input type="number" min={0} value={acceptedQty} onChange={(e) => setAcceptedQty(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Rejected Qty</label>
            <input type="number" min={0} value={rejectedQty} onChange={(e) => setRejectedQty(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div className="flex items-end">
            <button type="button" onClick={() => createGRN.mutate()} className="w-full rounded-lg bg-sky-700 py-2 text-sm font-semibold text-white">
              Create GRN
            </button>
          </div>
        </div>
      )}

      <DataTable
        data={receipts?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.receiptNumber.toLowerCase().includes(q)}
      />
    </div>
  );
}
