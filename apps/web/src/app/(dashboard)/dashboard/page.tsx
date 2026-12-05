'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  Factory,
  Package,
  ShieldAlert,
  Truck,
  Users,
} from 'lucide-react';
import { apiRequest } from '@/lib/api/client';

interface DashboardSummary {
  kpis: {
    totalSuppliers: number;
    activeSuppliers: number;
    activePurchaseOrders: number;
    pendingGoodsReceipts: number;
    totalInventoryValue: number;
    lowStockCount: number;
    openWorkOrders: number;
    productionCompletionRatePct: number;
    qualityRejectionRatePct: number;
    pendingDispatches: number;
    procurementSpend: number;
  };
  lowStockMaterials: Array<{ id: string; sku: string; name: string; reorderPoint: number; safetyStock: number }>;
  supplierPerformance: Array<{ code: string; name: string; rating: number; leadTimeDays: number }>;
  inventoryByMaterial: Array<{ sku: string; name: string; onHand: number; reserved: number; available: number; value: number }>;
  recentActivities: Array<{ id: string; action: string; entityType: string; entityId: string; createdAt: string }>;
}

export default function ExecutiveDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => apiRequest<DashboardSummary>('/planning/dashboard-summary'),
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Unable to load executive dashboard telemetry. Ensure SupplySphere API is running.
      </div>
    );
  }

  const { kpis, lowStockMaterials, supplierPerformance, inventoryByMaterial, recentActivities } = data.data;

  const cards = [
    { label: 'Active Suppliers', value: `${kpis.activeSuppliers} / ${kpis.totalSuppliers}`, icon: Users, tone: 'text-sky-700' },
    { label: 'Active Purchase Orders', value: kpis.activePurchaseOrders, icon: ClipboardCheck, tone: 'text-indigo-700' },
    { label: 'Pending Goods Receipts', value: kpis.pendingGoodsReceipts, icon: Package, tone: 'text-amber-700' },
    { label: 'Total Inventory Value', value: `$${kpis.totalInventoryValue.toLocaleString()}`, icon: Boxes, tone: 'text-emerald-700' },
    { label: 'Low-Stock Materials', value: kpis.lowStockCount, icon: AlertTriangle, tone: 'text-red-600' },
    { label: 'Open Work Orders', value: kpis.openWorkOrders, icon: Factory, tone: 'text-sky-700' },
    { label: 'Completion Rate', value: `${kpis.productionCompletionRatePct}%`, icon: CheckCircle2, tone: 'text-emerald-700' },
    { label: 'QC Rejection Rate', value: `${kpis.qualityRejectionRatePct}%`, icon: ShieldAlert, tone: 'text-orange-700' },
    { label: 'Pending Dispatches', value: kpis.pendingDispatches, icon: Truck, tone: 'text-indigo-700' },
    { label: 'Procurement Spend', value: `$${kpis.procurementSpend.toLocaleString()}`, icon: DollarSign, tone: 'text-slate-800' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Executive Operations Control Tower</h1>
          <p className="text-sm text-slate-500">Live procurement, inventory ledger, manufacturing & quality KPIs</p>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.label}</span>
                <Icon className={`h-4 w-4 ${card.tone}`} />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
            </div>
          );
        })}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
            Inventory On-Hand vs Reserved by SKU
          </h2>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={inventoryByMaterial}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="sku" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="available" name="Available" fill="#0369a1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="reserved" name="Reserved" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
            Supplier Rating & Lead Time Benchmark
          </h2>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={supplierPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="rating" name="Quality Rating (/5)" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="leadTimeDays" name="Lead Time (Days)" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Low-Stock Alert Watchlist</h2>
          {lowStockMaterials.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">All materials are currently above reorder thresholds.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {lowStockMaterials.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{m.sku}</p>
                    <p className="text-xs text-slate-500">{m.name}</p>
                  </div>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                    Reorder @ {m.reorderPoint}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Recent Auditable Activities</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {recentActivities.slice(0, 6).map((act) => (
              <li key={act.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{act.action}</p>
                  <p className="text-slate-500">
                    {act.entityType} ({act.entityId.slice(0, 12)})
                  </p>
                </div>
                <span className="text-slate-400">{new Date(act.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
