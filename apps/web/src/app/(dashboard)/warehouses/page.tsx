'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { useToast } from '@/components/shared/ToastProvider';

interface Warehouse {
  id: string;
  code: string;
  name: string;
  plantId: string;
  bins: Array<{ id: string; code: string; zone: string }>;
}

export default function WarehousesPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [fromWh, setFromWh] = useState('wh-detroit-main');
  const [toWh, setToWh] = useState('wh-austin-fg');
  const [materialId, setMaterialId] = useState('mat-pump-fg');
  const [qty, setQty] = useState(5);
  const [newWhCode, setNewWhCode] = useState('');
  const [newWhName, setNewWhName] = useState('');

  const { data: warehouses, isLoading } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiRequest<Warehouse[]>('/warehouses'),
  });

  const { data: materials } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<Array<{ id: string; sku: string; name: string }>>('/materials'),
  });

  const transfer = useMutation({
    mutationFn: () =>
      apiRequest('/inventory/transfers', {
        method: 'POST',
        body: JSON.stringify({
          fromWarehouseId: fromWh,
          toWarehouseId: toWh,
          items: [{ materialId, quantity: qty }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      qc.invalidateQueries({ queryKey: ['inventory-ledger'] });
      pushToast({ title: 'Inter-warehouse transfer completed', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Transfer failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const createWh = useMutation({
    mutationFn: () =>
      apiRequest('/warehouses', {
        method: 'POST',
        body: JSON.stringify({ plantId: 'plant-detroit', code: newWhCode, name: newWhName }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['warehouses'] });
      pushToast({ title: 'Warehouse created', variant: 'success' });
      setNewWhCode('');
      setNewWhName('');
    },
    onError: (err) => {
      pushToast({
        title: 'Failed to create warehouse',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Warehouse & Bin Management</h1>
        <p className="text-sm text-slate-500">Plant-scoped warehouses, storage bins, and inter-warehouse stock transfers</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Stock Transfer</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <select value={fromWh} onChange={(e) => setFromWh(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(warehouses?.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  From: {w.code}
                </option>
              ))}
            </select>
            <select value={toWh} onChange={(e) => setToWh(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(warehouses?.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  To: {w.code}
                </option>
              ))}
            </select>
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              {(materials?.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sku}
                </option>
              ))}
            </select>
            <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <button
            type="button"
            onClick={() => transfer.mutate()}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            <ArrowRightLeft className="h-4 w-4" />
            Execute Transfer
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Register Warehouse</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input value={newWhCode} onChange={(e) => setNewWhCode(e.target.value)} placeholder="Code (e.g. WH-DET-02)" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            <input value={newWhName} onChange={(e) => setNewWhName(e.target.value)} placeholder="Warehouse Name" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <button
            type="button"
            onClick={() => createWh.mutate()}
            disabled={!newWhCode || !newWhName}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add Warehouse
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="h-32 animate-pulse rounded-xl bg-slate-200" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(warehouses?.data ?? []).map((w) => (
            <div key={w.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">{w.name}</h3>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold">{w.code}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">Plant: {w.plantId}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {w.bins.map((b) => (
                  <span key={b.id} className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
                    {b.code} ({b.zone})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
