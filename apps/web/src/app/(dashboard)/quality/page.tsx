'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { useToast } from '@/components/shared/ToastProvider';
import { useAuth } from '@/store/auth';

interface Inspection {
  id: string;
  inspectionNumber: string;
  inspectionType: string;
  productionBatchId: string | null;
  status: string;
  notes: string | null;
}

interface QualityHold {
  id: string;
  inspectionId: string | null;
  productionBatchId: string | null;
  reason: string;
  status: string;
}

export default function QualityPage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [releaseHold, setReleaseHold] = useState<QualityHold | null>(null);
  const [batchId, setBatchId] = useState('batch-1001');
  const [passed, setPassed] = useState(true);

  const { data: inspections, isLoading } = useQuery({
    queryKey: ['quality-inspections'],
    queryFn: () => apiRequest<Inspection[]>('/quality/inspections'),
  });

  const { data: holds } = useQuery({
    queryKey: ['quality-holds'],
    queryFn: () => apiRequest<QualityHold[]>('/quality/holds'),
  });

  const createInspection = useMutation({
    mutationFn: () =>
      apiRequest('/quality/inspections', {
        method: 'POST',
        body: JSON.stringify({
          inspectionType: 'FINAL',
          productionBatchId: batchId,
          notes: passed ? 'Passed QC check' : 'Failed QC check',
          items: [{ parameterName: 'Pressure & Vibration', expectedSpec: '120 PSI', measuredValue: passed ? '121 PSI' : '90 PSI', passed }],
          defects: passed ? [] : [{ defectCode: 'PRES-LOW', severity: 'CRITICAL', quantity: 1, description: 'Failed pressure hold' }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-inspections'] });
      qc.invalidateQueries({ queryKey: ['quality-holds'] });
      pushToast({ title: 'Inspection recorded', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Inspection failed', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/quality/inspections/${id}/release`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'APPROVED_FOR_RELEASE', notes: 'Inspector verified rework' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quality-holds'] });
      qc.invalidateQueries({ queryKey: ['production-batches'] });
      pushToast({ title: 'Quality hold released', variant: 'success' });
      setReleaseHold(null);
    },
    onError: (err) => {
      pushToast({ title: 'Release blocked', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
      setReleaseHold(null);
    },
  });

  const cols: ColumnDef<Inspection>[] = [
    { key: 'num', header: 'Inspection #', render: (r) => <span className="font-mono font-semibold">{r.inspectionNumber}</span> },
    { key: 'type', header: 'Type', render: (r) => r.inspectionType },
    { key: 'batch', header: 'Batch', render: (r) => r.productionBatchId ?? '—' },
    { key: 'notes', header: 'Notes', render: (r) => r.notes ?? '—' },
    { key: 'status', header: 'Result', render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quality Management & Holds</h1>
        <p className="text-sm text-slate-500">Inspections, defect tracking, automatic quarantine holds & authorized inspector releases</p>
      </div>

      {hasPermission('quality:write') && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <input value={batchId} onChange={(e) => setBatchId(e.target.value)} placeholder="Batch ID" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          <select value={passed ? 'PASS' : 'FAIL'} onChange={(e) => setPassed(e.target.value === 'PASS')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            <option value="PASS">PASS Inspection</option>
            <option value="FAIL">FAIL (Auto-Hold)</option>
          </select>
          <button type="button" onClick={() => createInspection.mutate()} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-1.5 text-sm font-semibold text-white">
            <Plus className="h-4 w-4" />
            Record Inspection
          </button>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Active & Historical Quality Holds</h2>
        <div className="mt-3 space-y-2">
          {(holds?.data ?? []).map((h) => (
            <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <p className="font-semibold text-slate-900">{h.reason}</p>
                <p className="text-xs text-slate-500">Batch: {h.productionBatchId ?? 'N/A'}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={h.status} />
                {h.status === 'ACTIVE' && hasPermission('quality:release') && (
                  <button
                    type="button"
                    onClick={() => setReleaseHold(h)}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Release Hold
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <DataTable
        data={inspections?.data ?? []}
        columns={cols}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.inspectionNumber.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)}
      />

      <ConfirmDialog
        open={Boolean(releaseHold)}
        title="Release Quality Hold"
        description={`Confirm quality release for "${releaseHold?.reason}"? Only authorized Quality Inspectors may release quarantined stock for dispatch.`}
        confirmLabel="Release Hold"
        loading={releaseMutation.isPending}
        onConfirm={() => releaseHold && releaseMutation.mutate(releaseHold.id)}
        onCancel={() => setReleaseHold(null)}
      />
    </div>
  );
}
