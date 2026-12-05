'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, CheckCircle2, Play, Plus, Rocket, XCircle } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface WorkOrder {
  id: string;
  workOrderNumber: string;
  productId: string;
  warehouseId: string;
  bomVersionId: string;
  plannedQty: number;
  producedQty: number;
  status: string;
  priority: number;
}

interface WorkOrderDetail extends WorkOrder {
  reservations: Array<{
    id: string;
    materialId: string;
    warehouseId: string;
    requiredQty: number;
    reservedQty: number;
    issuedQty: number;
    status: string;
  }>;
}

export default function WorkOrdersPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [plannedQty, setPlannedQty] = useState(10);
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['work-orders'],
    queryFn: () => apiRequest<WorkOrder[]>('/work-orders'),
  });

  const { data: detail } = useQuery({
    queryKey: ['work-order-detail', selectedWoId],
    queryFn: () => apiRequest<WorkOrderDetail>(`/work-orders/${selectedWoId}`),
    enabled: Boolean(selectedWoId),
  });

  const createWO = useMutation({
    mutationFn: () =>
      apiRequest('/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          plantId: 'plant-detroit',
          warehouseId: 'wh-detroit-main',
          productId: 'prod-pump-x100',
          bomVersionId: 'bom-ver-pump-2',
          plannedQty,
          priority: 2,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['work-orders'] });
      pushToast({ title: 'Work order created', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Create failed', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const transition = useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: unknown }) =>
      apiRequest(`/work-orders/${id}/${action}`, { method: 'POST', body: JSON.stringify(body ?? {}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['work-orders'] });
      qc.invalidateQueries({ queryKey: ['work-order-detail'] });
      qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: 'Work order updated', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Workflow blocked', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const issueMaterial = useMutation({
    mutationFn: ({ woId, materialId, warehouseId, quantity }: { woId: string; materialId: string; warehouseId: string; quantity: number }) =>
      apiRequest(`/work-orders/${woId}/material-issues`, {
        method: 'POST',
        body: JSON.stringify({ items: [{ materialId, warehouseId, quantity }] }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['work-order-detail'] });
      qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      qc.invalidateQueries({ queryKey: ['inventory-ledger'] });
      pushToast({ title: 'Materials issued from reserved stock', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Material issue rejected', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const columns: ColumnDef<WorkOrder>[] = [
    { key: 'num', header: 'WO #', sortable: true, sortValue: (r) => r.workOrderNumber, render: (r) => <span className="font-mono font-semibold">{r.workOrderNumber}</span> },
    { key: 'prod', header: 'Product', render: (r) => r.productId },
    { key: 'qty', header: 'Planned / Produced', render: (r) => `${r.plannedQty} / ${r.producedQty}` },
    { key: 'status', header: 'State', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: 'State Transitions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedWoId(r.id)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Boxes className="h-3 w-3" />
            Materials
          </button>
          {['DRAFT', 'PLANNED'].includes(r.status) && (
            <button
              type="button"
              onClick={() => transition.mutate({ id: r.id, action: 'release' })}
              className="inline-flex items-center gap-1 rounded bg-sky-700 px-2 py-1 text-xs font-medium text-white hover:bg-sky-800"
            >
              <Rocket className="h-3 w-3" />
              Release
            </button>
          )}
          {r.status === 'RELEASED' && (
            <button
              type="button"
              onClick={() => transition.mutate({ id: r.id, action: 'start' })}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Play className="h-3 w-3" />
              Start
            </button>
          )}
          {r.status === 'IN_PROGRESS' && (
            <button
              type="button"
              onClick={() => transition.mutate({ id: r.id, action: 'complete', body: { outputQty: r.plannedQty, scrapQty: 0 } })}
              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3 w-3" />
              Complete
            </button>
          )}
          {['DRAFT', 'PLANNED', 'RELEASED'].includes(r.status) && (
            <button
              type="button"
              onClick={() => transition.mutate({ id: r.id, action: 'cancel' })}
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <XCircle className="h-3 w-3" />
              Cancel
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Work Orders & Atomic Reservations</h1>
          <p className="text-sm text-slate-500">Strict production state machine with concurrency-safe stock reservations & material issue</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            value={plannedQty}
            onChange={(e) => setPlannedQty(Number(e.target.value))}
            className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={() => createWO.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            <Plus className="h-4 w-4" />
            New Work Order
          </button>
        </div>
      </div>

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.workOrderNumber.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)}
      />

      {detail?.data && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
              Material Reservations & Issues — {detail.data.workOrderNumber}
            </h2>
            <StatusBadge status={detail.data.status} />
          </div>
          <div className="mt-3 space-y-2">
            {detail.data.reservations.length === 0 ? (
              <p className="text-xs text-slate-500">No material reservations yet. Release the work order to lock materials atomically.</p>
            ) : (
              detail.data.reservations.map((resv) => {
                const remaining = Math.max(0, resv.reservedQty - resv.issuedQty);
                return (
                  <div key={resv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">{resv.materialId}</span>
                      <span className="ml-3 text-slate-600">
                        Reserved: {resv.reservedQty} | Issued: {resv.issuedQty} | Remaining: {remaining}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={resv.status} />
                      {remaining > 0 && ['RELEASED', 'IN_PROGRESS'].includes(detail.data.status) && (
                        <button
                          type="button"
                          onClick={() =>
                            issueMaterial.mutate({
                              woId: detail.data.id,
                              materialId: resv.materialId,
                              warehouseId: resv.warehouseId,
                              quantity: remaining,
                            })
                          }
                          className="rounded bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                        >
                          Issue {remaining}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
