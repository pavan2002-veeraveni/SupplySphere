'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api/client';

interface AnalyticsOverview {
  supplierPerformance: Array<{ supplier_code: string; supplier_name: string; total_orders: number; rating?: number; on_time_rate_pct?: string }>;
  inventoryAging: Array<{ sku: string; material_name: string; lot_number: string; days_in_stock: number; aging_bucket: string; valuation: number | string }>;
  productionYield: Array<{ work_order_number: string; batch_number: string; output_qty: number | string; scrap_qty: number | string; yield_pct: number | string }>;
  orderFulfillment: { total_dispatch_orders: number; delivered_on_time: number; in_transit: number; pending_or_ready: number };
  downtime: Array<{ work_center: string; reason_code: string; durationMinutes?: number; total_downtime_minutes?: number }>;
}

export default function AnalyticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => apiRequest<AnalyticsOverview>('/planning/analytics/overview'),
  });

  if (isLoading) return <div className="h-64 animate-pulse rounded-xl bg-slate-200" />;
  const report = data?.data;
  if (!report) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Operational Analytics & Reports</h1>
        <p className="text-sm text-slate-500">Supplier performance, inventory aging, production yield, fulfillment & downtime</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Inventory Aging Valuation</h2>
          <table className="mt-3 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">SKU</th>
                <th className="py-2">Lot</th>
                <th className="py-2">Bucket</th>
                <th className="py-2">Valuation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.inventoryAging.map((row, idx) => (
                <tr key={idx}>
                  <td className="py-2 font-mono font-semibold">{row.sku}</td>
                  <td className="py-2">{row.lot_number}</td>
                  <td className="py-2">{row.aging_bucket}</td>
                  <td className="py-2 font-semibold">${row.valuation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Production Yield & Scrap</h2>
          <table className="mt-3 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">Work Order</th>
                <th className="py-2">Batch</th>
                <th className="py-2">Output / Scrap</th>
                <th className="py-2">Yield %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.productionYield.map((row, idx) => (
                <tr key={idx}>
                  <td className="py-2 font-mono font-semibold">{row.work_order_number}</td>
                  <td className="py-2">{row.batch_number}</td>
                  <td className="py-2">
                    {row.output_qty} / {row.scrap_qty}
                  </td>
                  <td className="py-2 font-bold text-emerald-700">{row.yield_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Order Fulfillment Summary</h2>
          <div className="mt-4 grid grid-cols-4 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Total</p>
              <p className="text-xl font-bold">{report.orderFulfillment.total_dispatch_orders}</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3">
              <p className="text-xs text-emerald-700">Delivered</p>
              <p className="text-xl font-bold text-emerald-800">{report.orderFulfillment.delivered_on_time}</p>
            </div>
            <div className="rounded-lg bg-sky-50 p-3">
              <p className="text-xs text-sky-700">In Transit</p>
              <p className="text-xl font-bold text-sky-800">{report.orderFulfillment.in_transit}</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-3">
              <p className="text-xs text-amber-700">Pending</p>
              <p className="text-xl font-bold text-amber-800">{report.orderFulfillment.pending_or_ready}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Production Downtime Events</h2>
          <ul className="mt-3 space-y-2 text-xs">
            {report.downtime.map((d, idx) => (
              <li key={idx} className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 p-2.5">
                <span>
                  <strong>{d.work_center}</strong> — {d.reason_code}
                </span>
                <span className="font-semibold">{d.durationMinutes ?? d.total_downtime_minutes ?? 0} mins</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
