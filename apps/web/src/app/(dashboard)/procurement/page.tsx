'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface Requisition {
  id: string;
  requisitionNumber: string;
  plantId: string;
  status: string;
  neededByDate: string | null;
  notes: string | null;
  items: Array<{ materialId: string; quantity: number; estimatedUnitPrice: number }>;
  createdAt: string;
}

export default function ProcurementPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [materialId, setMaterialId] = useState('mat-impeller');
  const [quantity, setQuantity] = useState(50);
  const [notes, setNotes] = useState('');

  const { data: reqs, isLoading } = useQuery({
    queryKey: ['requisitions'],
    queryFn: () => apiRequest<Requisition[]>('/purchase-orders/requisitions'),
  });

  const { data: materials } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<Array<{ id: string; sku: string; name: string; standardCost: number }>>('/materials'),
  });

  const createReq = useMutation({
    mutationFn: () => {
      const mat = materials?.data.find((m) => m.id === materialId);
      return apiRequest('/purchase-orders/requisitions', {
        method: 'POST',
        body: JSON.stringify({
          plantId: 'plant-detroit',
          notes,
          items: [{ materialId, quantity, estimatedUnitPrice: mat?.standardCost ?? 50 }],
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['requisitions'] });
      pushToast({ title: 'Purchase requisition submitted', variant: 'success' });
      setShowForm(false);
      setNotes('');
    },
    onError: (err) => {
      pushToast({
        title: 'Requisition failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const columns: ColumnDef<Requisition>[] = [
    { key: 'num', header: 'Requisition #', sortable: true, sortValue: (r) => r.requisitionNumber, render: (r) => <span className="font-mono font-semibold">{r.requisitionNumber}</span> },
    { key: 'plant', header: 'Plant', render: (r) => r.plantId },
    { key: 'lines', header: 'Line Items', render: (r) => r.items.map((i) => `${i.materialId} (${i.quantity})`).join(', ') },
    { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '—' },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Procurement Requisitions</h1>
          <p className="text-sm text-slate-500">Internal material requests and pre-PO demand intake</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
        >
          <Plus className="h-4 w-4" />
          New Requisition
        </button>
      </div>

      {showForm && (
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4">
          <div>
            <label className="text-xs font-semibold text-slate-600">Material</label>
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(materials?.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sku} — {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Quantity</label>
            <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Notes</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Safety stock replenishment" />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => createReq.mutate()}
              disabled={createReq.isPending}
              className="w-full rounded-lg bg-sky-700 py-2 text-sm font-semibold text-white hover:bg-sky-800"
            >
              Submit Requisition
            </button>
          </div>
        </div>
      )}

      <DataTable
        data={reqs?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.requisitionNumber.toLowerCase().includes(q) || (r.notes ?? '').toLowerCase().includes(q)}
      />
    </div>
  );
}
