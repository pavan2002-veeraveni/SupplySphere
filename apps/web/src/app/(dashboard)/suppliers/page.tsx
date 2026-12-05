'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle, Plus } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { useToast } from '@/components/shared/ToastProvider';
import { useAuth } from '@/store/auth';

interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  status: string;
  paymentTerms: string;
  leadTimeDays: number;
  rating: number;
}

const schema = z.object({
  code: z.string().min(2, 'Code required'),
  name: z.string().min(2, 'Supplier name required'),
  category: z.string().min(2, 'Category required'),
  paymentTerms: z.string().min(2),
  leadTimeDays: z.coerce.number().int().min(0),
});

type SupplierForm = z.infer<typeof schema>;

export default function SuppliersPage() {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [approveTarget, setApproveTarget] = useState<Supplier | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['suppliers', statusFilter],
    queryFn: () =>
      apiRequest<Supplier[]>(`/suppliers${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SupplierForm>({
    resolver: zodResolver(schema),
    defaultValues: { paymentTerms: 'NET_30', leadTimeDays: 7 },
  });

  const createSupplier = useMutation({
    mutationFn: (body: SupplierForm) => apiRequest('/suppliers', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      pushToast({ title: 'Supplier registered', variant: 'success' });
      reset();
      setShowForm(false);
    },
    onError: (err) => {
      pushToast({
        title: 'Failed to create supplier',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    },
  });

  const approveSupplier = useMutation({
    mutationFn: (id: string) => apiRequest(`/suppliers/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      pushToast({ title: 'Supplier approved to ACTIVE', variant: 'success' });
      setApproveTarget(null);
    },
    onError: (err) => {
      pushToast({
        title: 'Approval failed',
        description: err instanceof ApiClientError ? err.message : 'Error',
        variant: 'error',
      });
    },
  });

  const columns: ColumnDef<Supplier>[] = [
    { key: 'code', header: 'Code', sortable: true, sortValue: (r) => r.code, render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
    { key: 'name', header: 'Supplier Name', sortable: true, sortValue: (r) => r.name, render: (r) => r.name },
    { key: 'category', header: 'Category', render: (r) => r.category },
    { key: 'terms', header: 'Terms', render: (r) => r.paymentTerms },
    { key: 'lead', header: 'Lead Time', sortable: true, sortValue: (r) => r.leadTimeDays, render: (r) => `${r.leadTimeDays} days` },
    { key: 'rating', header: 'Rating', sortable: true, sortValue: (r) => r.rating, render: (r) => `${r.rating.toFixed(2)} / 5` },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        r.status === 'PENDING' && hasPermission('suppliers:write') ? (
          <button
            type="button"
            onClick={() => setApproveTarget(r)}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <CheckCircle className="h-3.5 w-3.5" />
            Approve
          </button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Supplier Management</h1>
          <p className="text-sm text-slate-500">Vendor onboarding, approvals, lead times, and compliance status</p>
        </div>
        {hasPermission('suppliers:write') && (
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            <Plus className="h-4 w-4" />
            Register Supplier
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit((v) => createSupplier.mutate(v))}
          className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
        >
          <div>
            <label className="text-xs font-semibold text-slate-600">Supplier Code</label>
            <input {...register('code')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="SUP-004" />
            {errors.code && <p className="mt-1 text-xs text-red-600">{errors.code.message}</p>}
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Name</label>
            <input {...register('name')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Acme Alloys" />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Category</label>
            <input {...register('category')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" placeholder="Metals" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Payment Terms</label>
            <input {...register('paymentTerms')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="text-xs font-semibold text-slate-600">Lead Days</label>
              <input type="number" {...register('leadTimeDays')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <button
              type="submit"
              disabled={isSubmitting || createSupplier.isPending}
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
            >
              Save
            </button>
          </div>
        </form>
      )}

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchPlaceholder="Search supplier code or name..."
        searchFilter={(r, q) =>
          r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
        }
        filterSlot={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            aria-label="Filter supplier status"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="PENDING">PENDING</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>
        }
      />

      <ConfirmDialog
        open={Boolean(approveTarget)}
        title="Approve Supplier"
        description={`Activate supplier ${approveTarget?.name} (${approveTarget?.code}) so purchase orders can be issued?`}
        confirmLabel="Approve Supplier"
        loading={approveSupplier.isPending}
        onConfirm={() => approveTarget && approveSupplier.mutate(approveTarget.id)}
        onCancel={() => setApproveTarget(null)}
      />
    </div>
  );
}
