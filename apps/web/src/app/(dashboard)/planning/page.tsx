'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { useToast } from '@/components/shared/ToastProvider';

interface MrpResult {
  source: string;
  planning_date: string;
  requirements: Array<{
    material_id: string;
    sku: string;
    material_name: string;
    uom: string;
    gross_requirement: number | string;
    on_hand_qty: number | string;
    reserved_qty: number | string;
    available_qty: number | string;
    incoming_po_qty: number | string;
    safety_stock: number | string;
    net_requirement: number | string;
    below_reorder_point: boolean;
  }>;
  recommendations: Array<{
    material_id: string;
    sku: string;
    material_name: string;
    recommended_qty: number | string;
    uom: string;
  }>;
}

export default function PlanningPage() {
  const { pushToast } = useToast();
  const [demandQty, setDemandQty] = useState(100);
  const [result, setResult] = useState<MrpResult | null>(null);

  const runMrp = useMutation({
    mutationFn: () =>
      apiRequest<MrpResult>('/planning/mrp/run', {
        method: 'POST',
        body: JSON.stringify({ demands: [{ productId: 'prod-pump-x100', quantity: demandQty }] }),
      }),
    onSuccess: (res) => {
      setResult(res.data);
      pushToast({ title: 'MRP explosion completed', description: `Engine: ${res.data.source}`, variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'MRP execution failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Material Requirement Planning (MRP)</h1>
          <p className="text-sm text-slate-500">
            Deterministic BOM explosion, gross-to-net requirements, safety stock & advisory purchase recommendations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Pump Demand Qty:</label>
          <input
            type="number"
            min={1}
            value={demandQty}
            onChange={(e) => setDemandQty(Number(e.target.value))}
            className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={() => runMrp.mutate()}
            disabled={runMrp.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            <Play className="h-4 w-4" />
            {runMrp.isPending ? 'Calculating...' : 'Run MRP Engine'}
          </button>
        </div>
      </div>

      {!result ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Set a production demand quantity above and click <strong>Run MRP Engine</strong> to compute material shortages and planned purchase recommendations.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
              Gross-to-Net Material Requirements ({result.source})
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2">SKU</th>
                    <th className="py-2">Material</th>
                    <th className="py-2">Gross Req</th>
                    <th className="py-2">Available</th>
                    <th className="py-2">Incoming PO</th>
                    <th className="py-2">Safety Stock</th>
                    <th className="py-2">Net Req</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.requirements.map((r) => (
                    <tr key={r.material_id}>
                      <td className="py-2 font-mono font-semibold">{r.sku}</td>
                      <td className="py-2">{r.material_name}</td>
                      <td className="py-2">{r.gross_requirement}</td>
                      <td className="py-2">{r.available_qty}</td>
                      <td className="py-2">{r.incoming_po_qty}</td>
                      <td className="py-2">{r.safety_stock}</td>
                      <td className={`py-2 font-bold ${Number(r.net_requirement) > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                        {r.net_requirement} {r.uom}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
            <h3 className="text-sm font-semibold text-amber-900">
              Advisory Planned Purchase Recommendations (Never Auto-Created)
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {result.recommendations.map((rec) => (
                <div key={rec.material_id} className="rounded-lg border border-amber-200 bg-white p-3 text-sm">
                  <p className="font-mono font-semibold text-slate-900">{rec.sku}</p>
                  <p className="text-xs text-slate-600">{rec.material_name}</p>
                  <p className="mt-2 font-bold text-amber-800">
                    Recommend Order: {rec.recommended_qty} {rec.uom}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
