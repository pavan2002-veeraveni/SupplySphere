'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QrCode, RefreshCw, Upload } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface IntegrationOverview {
  configs: Array<{ id: string; name: string; providerType: string; isMock: boolean; endpointUrl: string }>;
  webhookEvents: Array<{ id: string; source: string; eventType: string; status: string; retryCount: number }>;
}

export default function IntegrationsPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [scanCode, setScanCode] = useState('MAT-MOTOR-5HP');
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [csvContent, setCsvContent] = useState('sku,name,type,standardCost\nMAT-BOLT-M8,M8 Hex Bolt,RAW,0.45');

  const { data } = useQuery({
    queryKey: ['integrations'],
    queryFn: () => apiRequest<IntegrationOverview>('/integrations/configs'),
  });

  const scanMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ matchedType: string; scannedCode: string }>('/integrations/barcode/scan', {
        method: 'POST',
        body: JSON.stringify({ code: scanCode, format: 'QR' }),
      }),
    onSuccess: (res) => {
      setScanResult(`Matched ${res.data.matchedType}: ${res.data.scannedCode}`);
    },
    onError: (err) => {
      setScanResult(err instanceof ApiClientError ? err.message : 'Not found');
    },
  });

  const importCsv = useMutation({
    mutationFn: () =>
      apiRequest<{ successRows: number; failedRows: number }>('/integrations/import', {
        method: 'POST',
        body: JSON.stringify({ jobType: 'MATERIALS_CSV', fileName: 'materials.csv', content: csvContent }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      pushToast({
        title: `CSV Import Processed`,
        description: `${res.data.successRows} succeeded, ${res.data.failedRows} rejected`,
        variant: 'success',
      });
    },
  });

  const retryWebhook = useMutation({
    mutationFn: (id: string) => apiRequest(`/integrations/webhooks/${id}/retry`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      pushToast({ title: 'Webhook recovered', variant: 'success' });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Integrations, Barcode/QR & CSV/EDI</h1>
        <p className="text-sm text-slate-500">
          Sandbox providers are explicitly marked as MOCK; supports barcode lookup, CSV/EDI validation & webhook recovery
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {(data?.data.configs ?? []).map((cfg) => (
          <div key={cfg.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{cfg.name}</h2>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                {cfg.isMock ? 'MOCK SANDBOX' : 'LIVE'}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-500">{cfg.endpointUrl}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Barcode / QR Scanner Lookup</h2>
          <div className="mt-3 flex gap-2">
            <input value={scanCode} onChange={(e) => setScanCode(e.target.value)} className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono" />
            <button type="button" onClick={() => scanMutation.mutate()} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-1.5 text-sm font-semibold text-white">
              <QrCode className="h-4 w-4" />
              Scan
            </button>
          </div>
          {scanResult && <p className="mt-2 text-xs font-medium text-slate-700">{scanResult}</p>}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">CSV Material Import</h2>
          <textarea rows={3} value={csvContent} onChange={(e) => setCsvContent(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs" />
          <button type="button" onClick={() => importCsv.mutate()} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white">
            <Upload className="h-4 w-4" />
            Validate & Import CSV
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Webhook Event Log & Retry</h2>
        <div className="mt-3 space-y-2">
          {(data?.data.webhookEvents ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No inbound webhook events recorded yet.</p>
          ) : (
            (data?.data.webhookEvents ?? []).map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded border border-slate-200 p-2.5 text-xs">
                <span>
                  <strong>{w.source}</strong> • {w.eventType} (retries: {w.retryCount})
                </span>
                <div className="flex items-center gap-2">
                  <StatusBadge status={w.status} />
                  {w.status === 'FAILED' && (
                    <button type="button" onClick={() => retryWebhook.mutate(w.id)} className="inline-flex items-center gap-1 rounded bg-sky-700 px-2 py-1 text-white">
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
