'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Truck } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useToast } from '@/components/shared/ToastProvider';

interface DispatchOrder {
  id: string;
  dispatchNumber: string;
  customerName: string;
  destinationAddress: string;
  status: string;
  shipment: { trackingNumber: string; carrierName: string; providerType: string } | null;
}

export default function DispatchPage() {
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [customerName, setCustomerName] = useState('Great Lakes Energy Co');
  const [destinationAddress, setDestinationAddress] = useState('500 Turbine Way, Milwaukee, WI');
  const [batchId, setBatchId] = useState('batch-1001');
  const [qty, setQty] = useState(2);

  const { data: dispatches, isLoading } = useQuery({
    queryKey: ['dispatch-orders'],
    queryFn: () => apiRequest<DispatchOrder[]>('/dispatch'),
  });

  const { data: batches } = useQuery({
    queryKey: ['production-batches'],
    queryFn: () => apiRequest<Array<{ id: string; batchNumber: string; status: string }>>('/production/batches'),
  });

  const createDispatch = useMutation({
    mutationFn: () =>
      apiRequest('/dispatch', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: 'wh-detroit-main',
          customerName,
          destinationAddress,
          items: [
            {
              productId: 'prod-pump-x100',
              materialId: 'mat-pump-fg',
              productionBatchId: batchId,
              quantity: qty,
            },
          ],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dispatch-orders'] });
      pushToast({ title: 'Dispatch order created', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Quality/Stock Gate Blocked', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const shipOrder = useMutation({
    mutationFn: (id: string) => apiRequest(`/dispatch/${id}/ship`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dispatch-orders'] });
      qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: 'Shipment created & finished goods deducted', variant: 'success' });
    },
    onError: (err) => {
      pushToast({ title: 'Shipment blocked', description: err instanceof ApiClientError ? err.message : 'Error', variant: 'error' });
    },
  });

  const confirmDelivery = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/dispatch/${id}/deliver`, {
        method: 'POST',
        body: JSON.stringify({ receivedBy: 'Site Receiving Lead' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dispatch-orders'] });
      pushToast({ title: 'Delivery confirmed', variant: 'success' });
    },
  });

  const cols: ColumnDef<DispatchOrder>[] = [
    { key: 'num', header: 'Dispatch #', render: (r) => <span className="font-mono font-semibold">{r.dispatchNumber}</span> },
    { key: 'cust', header: 'Customer', render: (r) => r.customerName },
    { key: 'dest', header: 'Destination', render: (r) => r.destinationAddress },
    { key: 'trk', header: 'Tracking (Sandbox)', render: (r) => r.shipment?.trackingNumber ?? 'Pending shipment' },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'act',
      header: 'Actions',
      render: (r) => (
        <div className="flex gap-2">
          {r.status === 'READY' && (
            <button type="button" onClick={() => shipOrder.mutate(r.id)} className="inline-flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white">
              <Truck className="h-3.5 w-3.5" />
              Ship
            </button>
          )}
          {r.status === 'SHIPPED' && (
            <button type="button" onClick={() => confirmDelivery.mutate(r.id)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Deliver
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dispatch & Shipment Tracking</h1>
        <p className="text-sm text-slate-500">Quality-gated finished goods dispatch, sandbox carrier tracking & delivery confirmations</p>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-5">
        <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <input value={destinationAddress} onChange={(e) => setDestinationAddress(e.target.value)} placeholder="Destination" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
          {(batches?.data ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.batchNumber} ({b.status})
            </option>
          ))}
        </select>
        <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <button type="button" onClick={() => createDispatch.mutate()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-4 py-1.5 text-sm font-semibold text-white">
          <Plus className="h-4 w-4" />
          Create Dispatch
        </button>
      </div>

      <DataTable
        data={dispatches?.data ?? []}
        columns={cols}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.dispatchNumber.toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q)}
      />
    </div>
  );
}
