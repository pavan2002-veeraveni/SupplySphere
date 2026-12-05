'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitCommitHorizontal, Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface Batch {
  id: string;
  batchNumber: string;
  workOrderId: string;
  status: string;
  outputQty: number;
  scrapQty: number;
  startedAt: string;
}

interface Downtime {
  id: string;
  workCenter: string;
  reasonCode: string;
  description: string;
  durationMinutes: number;
  startedAt: string;
}

interface Genealogy {
  batch: Batch;
  workOrder: { workOrderNumber: string } | null;
  product: { sku: string; name: string } | null;
  rawMaterialTrace: Array<{
    materialSku: string;
    lotNumber: string | null;
    supplier: { code: string; name: string } | null;
    goodsReceipt: { receiptNumber: string } | null;
  }>;
  inspections: Array<{ inspectionNumber: string; status: string }>;
  dispatches: Array<{ dispatchNumber: string; customerName: string; status: string }>;
}

export default function ProductionPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [workCenter, setWorkCenter] = useState('ASSEMBLY-LINE-1');
  const [reasonCode, setReasonCode] = useState('SENSOR_FAULT');
  const [durationMinutes, setDurationMinutes] = useState(25);

  const { data: batches, isLoading } = useQuery({
    queryKey: ['production-batches'],
    queryFn: () => apiRequest<Batch[]>('/production/batches'),
  });

  const { data: downtimes } = useQuery({
    queryKey: ['production-downtime'],
    queryFn: () => apiRequest<Downtime[]>('/production/downtime'),
  });

  const { data: genealogy } = useQuery({
    queryKey: ['batch-genealogy', selectedBatchId],
    queryFn: () => apiRequest<Genealogy>(`/production/batches/${selectedBatchId}/genealogy`),
    enabled: Boolean(selectedBatchId),
  });

  const logDowntime = useMutation({
    mutationFn: () =>
      apiRequest('/production/downtime', {
        method: 'POST',
        body: JSON.stringify({
          plantId: 'plant-detroit',
          workCenter,
          reasonCode,
          durationMinutes,
          description: 'Logged from production floor view',
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production-downtime'] });
      pushToast({ title: 'Downtime event recorded', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Failed to log downtime', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const columns: ColumnDef<Batch>[] = [
    { key: 'num', header: 'Batch #', sortable: true, sortValue: (r) => r.batchNumber, render: (r) => <span className="font-mono font-semibold">{r.batchNumber}</span> },
    { key: 'wo', header: 'Work Order', render: (r) => r.workOrderId },
    { key: 'out', header: 'Output / Scrap', render: (r) => `${r.outputQty} / ${r.scrapQty}` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'trace',
      header: 'Genealogy',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedBatchId(r.id)}
          className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
        >
          <GitCommitHorizontal className="h-3.5 w-3.5" />
          Trace Chain
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Production Batches, Downtime & Genealogy</h1>
        <p className="text-sm text-slate-500">
          Full end-to-end traceability: Supplier → Goods Receipt → Lot → Issue → Batch → Quality → Dispatch
        </p>
      </div>

      <DataTable
        data={batches?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.batchNumber.toLowerCase().includes(q)}
      />

      {genealogy?.data && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
            Genealogy Trace: {genealogy.data.batch.batchNumber}
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-slate-900">1. Raw Materials & Suppliers</p>
              {genealogy.data.rawMaterialTrace.map((t, idx) => (
                <p key={idx} className="mt-1 text-slate-700">
                  {t.materialSku} • Lot {t.lotNumber ?? 'N/A'} • {t.supplier?.name ?? 'Internal'} ({t.goodsReceipt?.receiptNumber ?? 'Opening'})
                </p>
              ))}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-slate-900">2. Quality Inspections</p>
              {genealogy.data.inspections.map((i) => (
                <p key={i.inspectionNumber} className="mt-1 text-slate-700">
                  {i.inspectionNumber} — {i.status}
                </p>
              ))}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-slate-900">3. Customer Dispatches</p>
              {genealogy.data.dispatches.length === 0 ? (
                <p className="mt-1 text-slate-500">Not yet dispatched</p>
              ) : (
                genealogy.data.dispatches.map((d) => (
                  <p key={d.dispatchNumber} className="mt-1 text-slate-700">
                    {d.dispatchNumber} → {d.customerName} ({d.status})
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Production Downtime Log</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <input value={workCenter} onChange={(e) => setWorkCenter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Work Center" />
          <input value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Reason Code" />
          <input type="number" min={1} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          <button type="button" onClick={() => logDowntime.mutate()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white">
            <Plus className="h-4 w-4" />
            Log Downtime
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {(downtimes?.data ?? []).map((dt) => (
            <div key={dt.id} className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span>
                <strong>{dt.workCenter}</strong> • {dt.reasonCode}
              </span>
              <span className="font-semibold">{dt.durationMinutes} mins</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
