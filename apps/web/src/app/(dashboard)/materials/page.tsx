'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface Material {
  id: string;
  sku: string;
  name: string;
  type: string;
  standardCost: number;
  reorderPoint: number;
  safetyStock: number;
  leadTimeDays: number;
}

export default function MaterialsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<'RAW' | 'SEMI_FINISHED' | 'FINISHED' | 'PACKAGING'>('RAW');
  const [standardCost, setStandardCost] = useState(15);
  const [reorderPoint, setReorderPoint] = useState(25);

  const { data, isLoading } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<Material[]>('/materials'),
  });

  const createMaterial = useMutation({
    mutationFn: () =>
      apiRequest('/materials', {
        method: 'POST',
        body: JSON.stringify({ sku, name, type, standardCost, reorderPoint, safetyStock: 10, leadTimeDays: 5 }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      pushToast({ title: 'Material created in catalog', variant: 'success' });
      setSku('');
      setName('');
      setShowForm(false);
    },
    onError: (err) => {
      pushToast({
        title: 'Failed to add material',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const columns: ColumnDef<Material>[] = [
    { key: 'sku', header: 'SKU', sortable: true, sortValue: (r) => r.sku, render: (r) => <span className="font-mono font-semibold">{r.sku}</span> },
    { key: 'name', header: 'Material Name', sortable: true, sortValue: (r) => r.name, render: (r) => r.name },
    { key: 'type', header: 'Type', render: (r) => <StatusBadge status={r.type} /> },
    { key: 'cost', header: 'Std Cost', sortable: true, sortValue: (r) => r.standardCost, render: (r) => `$${r.standardCost.toFixed(2)}` },
    { key: 'rop', header: 'Reorder Point', render: (r) => r.reorderPoint },
    { key: 'safety', header: 'Safety Stock', render: (r) => r.safetyStock },
    { key: 'lead', header: 'Lead Time', render: (r) => `${r.leadTimeDays}d` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Material Master</h1>
          <p className="text-sm text-slate-500">Raw components, sub-assemblies, finished goods, and reorder thresholds</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
        >
          <Plus className="h-4 w-4" />
          New Material
        </button>
      </div>

      {showForm && (
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-5">
          <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Material Name" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            <option value="RAW">RAW</option>
            <option value="SEMI_FINISHED">SEMI_FINISHED</option>
            <option value="FINISHED">FINISHED</option>
            <option value="PACKAGING">PACKAGING</option>
          </select>
          <input type="number" value={standardCost} onChange={(e) => setStandardCost(Number(e.target.value))} placeholder="Cost" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          <div className="flex gap-2">
            <input type="number" value={reorderPoint} onChange={(e) => setReorderPoint(Number(e.target.value))} placeholder="ROP" className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            <button type="button" onClick={() => createMaterial.mutate()} className="flex-1 rounded-lg bg-sky-700 text-sm font-semibold text-white">
              Save
            </button>
          </div>
        </div>
      )}

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)}
      />
    </div>
  );
}
