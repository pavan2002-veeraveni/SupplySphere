'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api/client';
import { DataTable, type ColumnDef } from '@/components/tables/DataTable';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId: string | null;
  requestId: string | null;
  createdAt: string;
}

export default function AuditLogsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiRequest<AuditRow[]>('/audit-logs?limit=100'),
  });

  const cols: ColumnDef<AuditRow>[] = [
    { key: 'time', header: 'Timestamp', sortable: true, sortValue: (r) => r.createdAt, render: (r) => new Date(r.createdAt).toLocaleString() },
    { key: 'action', header: 'Action', sortable: true, sortValue: (r) => r.action, render: (r) => <span className="font-mono text-xs font-semibold">{r.action}</span> },
    { key: 'entity', header: 'Entity', render: (r) => `${r.entityType} (${r.entityId.slice(0, 14)})` },
    { key: 'actor', header: 'Actor', render: (r) => r.actorId ?? 'SYSTEM' },
    { key: 'req', header: 'Request ID', render: (r) => <span className="font-mono text-xs text-slate-400">{r.requestId ?? '—'}</span> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Immutable Audit Trail</h1>
        <p className="text-sm text-slate-500">Actor, action, affected resource, correlation request ID & timestamps</p>
      </div>
      <DataTable
        data={data?.data ?? []}
        columns={cols}
        isLoading={isLoading}
        getRowKey={(r) => r.id}
        searchFilter={(r, q) => r.action.toLowerCase().includes(q) || r.entityType.toLowerCase().includes(q)}
      />
    </div>
  );
}
