'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, SlidersHorizontal } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { useToast } from '@/components/shared/ToastProvider';
import { useAuth } from '@/store/auth';

interface BalanceRow {
  id: string;
  materialId: string;
  materialSku: string;
  materialName: string;
  warehouseId: string;
  warehouseCode: string;
  quantityOnHand: number;
  quantityReserved: number;
  availableQty: number;
  unitCost: number;
  isLowStock: boolean;
}

interface LedgerRow {
  id: string;
  materialId: string;
  warehouseId: string;
  movementType: string;
  quantity: number;
  reason: string | null;
  occurredAt: string;
}

export default function InventoryPage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'balances' | 'ledger'>('balances');
  const [materialId, setMaterialId] = useState('mat-motor');
  const [delta, setDelta] = useState(10);
  const [reason, setReason] = useState('Cycle count adjustment');

  const { data: balances, isLoading: balLoading } = useQuery({
    queryKey: ['inventory-balances'],
    queryFn: () => apiRequest<BalanceRow[]>('/inventory/balances'),
  });

  const { data: ledger, isLoading: ledLoading } = useQuery({
    queryKey: ['inventory-ledger'],
    queryFn: () => apiRequest<LedgerRow[]>('/inventory/ledger'),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiRequest('/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: 'wh-detroit-main',
          materialId,
          quantityDelta: delta,
          reason,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      qc.invalidateQueries({ queryKey: ['inventory-ledger'] });
      pushToast({ title: 'Adjustment posted to immutable ledger', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Adjustment rejected',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const balCols: ColumnDef<BalanceRow>[] = [
    { key: 'sku', header: 'SKU', sortable: true, sortValue: (r) => r.materialSku, render: (r) => <span className="font-mono font-semibold">{r.materialSku}</span> },
    { key: 'name', header: 'Material', render: (r) => r.materialName },
    { key: 'wh', header: 'Warehouse', render: (r) => r.warehouseCode },
    { key: 'onHand', header: 'On Hand', sortable: true, sortValue: (r) => r.quantityOnHand, render: (r) => r.quantityOnHand },
    { key: 'reserved', header: 'Reserved', render: (r) => r.quantityReserved },
    {
      key: 'avail',
      header: 'Available',
      sortable: true,
      sortValue: (r) => r.availableQty,
      render: (r) => (
        <span className={r.isLowStock ? 'font-bold text-red-600' : 'font-semibold text-emerald-700'}>
          {r.availableQty} {r.isLowStock ? '(LOW)' : ''}
        </span>
      ),
    },
    { key: 'val', header: 'Valuation', render: (r) => `$${(r.quantityOnHand * r.unitCost).toFixed(2)}` },
  ];

  const ledCols: ColumnDef<LedgerRow>[] = [
    { key: 'time', header: 'Timestamp', render: (r) => new Date(r.occurredAt).toLocaleString() },
    { key: 'type', header: 'Movement', render: (r) => <span className="font-mono text-xs font-semibold">{r.movementType}</span> },
    { key: 'mat', header: 'Material', render: (r) => r.materialId },
    { key: 'qty', header: 'Quantity', render: (r) => r.quantity },
    { key: 'reason', header: 'Reason', render: (r) => r.reason ?? '—' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Inventory & Immutable Ledger</h1>
          <p className="text-sm text-slate-500">Real-time available stock, reservations, and auditable movement history</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('balances')}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === 'balances' ? 'bg-sky-700 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
          >
            Balances
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === 'ledger' ? 'bg-sky-700 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
          >
            <ArrowLeftRight className="h-4 w-4" />
            Ledger History
          </button>
        </div>
      </div>

      {hasPermission('inventory:adjust') && (
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
          <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            {(balances?.data ?? []).map((b) => (
              <option key={b.id} value={b.materialId}>
                {b.materialSku} — {b.materialName}
              </option>
            ))}
          </select>
          <input type="number" value={delta} onChange={(e) => setDelta(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Delta (+/-)" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Audit reason" />
          <button
            type="button"
            onClick={() => adjustMutation.mutate()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Record Adjustment
          </button>
        </div>
      )}

      {tab === 'balances' ? (
        <DataTable
          data={balances?.data ?? []}
          columns={balCols}
          isLoading={balLoading}
          getRowKey={(r) => r.id}
          searchFilter={(r, q) => r.materialSku.toLowerCase().includes(q) || r.materialName.toLowerCase().includes(q)}
        />
      ) : (
        <DataTable
          data={ledger?.data ?? []}
          columns={ledCols}
          isLoading={ledLoading}
          getRowKey={(r) => r.id}
          searchFilter={(r, q) => r.movementType.toLowerCase().includes(q) || (r.reason ?? '').toLowerCase().includes(q)}
        />
      )}
    </div>
  );
}
