'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface BomHeader {
  id: string;
  code: string;
  name: string;
  productId: string;
  versions: Array<{
    id: string;
    versionNumber: number;
    status: string;
    isActive: boolean;
    components: Array<{ id: string; materialId: string; quantityPerUnit: number; scrapFactor: number }>;
  }>;
}

export default function BomPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [materialId, setMaterialId] = useState('mat-motor');
  const [qtyPerUnit, setQtyPerUnit] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['boms'],
    queryFn: () => apiRequest<BomHeader[]>('/bom'),
  });

  const { data: materials } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiRequest<Array<{ id: string; sku: string; name: string; type: string }>>('/materials'),
  });

  const createBom = useMutation({
    mutationFn: () =>
      apiRequest('/bom', {
        method: 'POST',
        body: JSON.stringify({
          productId: 'prod-pump-x100',
          code,
          name,
          components: [{ materialId, uomId: 'uom-ea', quantityPerUnit: qtyPerUnit, scrapFactor: 0 }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['boms'] });
      pushToast({ title: 'BOM draft created', variant: 'success' });
      setCode('');
      setName('');
    },
    onError: (err) => {
      pushToast({
        title: 'BOM rejected',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const approveVersion = useMutation({
    mutationFn: ({ bomId, versionId }: { bomId: string; versionId: string }) =>
      apiRequest(`/bom/${bomId}/approve`, { method: 'POST', body: JSON.stringify({ versionId }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['boms'] });
      pushToast({ title: 'BOM version approved & activated', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Approval failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Bill of Materials (BOM) & Versioning</h1>
        <p className="text-sm text-slate-500">Approved BOM versions, component quantities, and circular-dependency protection</p>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-5">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="BOM Code (e.g. BOM-X200)" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="BOM Description" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
          {(materials?.data ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.sku} ({m.type === 'FINISHED' ? 'FG - Circular test' : m.name})
            </option>
          ))}
        </select>
        <input type="number" min={0.01} step="0.1" value={qtyPerUnit} onChange={(e) => setQtyPerUnit(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <button
          type="button"
          onClick={() => createBom.mutate()}
          disabled={!code || !name}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Create BOM
        </button>
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-200" />
      ) : (
        <div className="space-y-4">
          {(data?.data ?? []).map((hdr) => (
            <div key={hdr.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{hdr.name}</h2>
                  <p className="text-xs font-mono text-slate-500">
                    {hdr.code} • Product: {hdr.productId}
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {hdr.versions.map((ver) => (
                  <div key={ver.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">Version {ver.versionNumber}</span>
                        <StatusBadge status={ver.status} />
                        {ver.isActive && (
                          <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
                            ACTIVE EFFECTIVE
                          </span>
                        )}
                      </div>
                      {ver.status !== 'APPROVED' && ver.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => approveVersion.mutate({ bomId: hdr.id, versionId: ver.id })}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve & Activate
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {ver.components.map((c) => (
                        <span key={c.id} className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
                          {c.materialId} × {c.quantityPerUnit}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
