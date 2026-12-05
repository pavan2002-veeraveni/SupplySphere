'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/store/auth';

export default function SettingsPage() {
  const { user, hasPermission } = useAuth();

  const { data: roles } = useQuery({
    queryKey: ['roles-matrix'],
    queryFn: () => apiRequest<Array<{ name: string; permissions: string[] }>>('/users/roles'),
  });

  const { data: users } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () =>
      apiRequest<Array<{ id: string; email: string; firstName: string; lastName: string; roles: string[]; approvalLimit: number }>>('/users'),
    enabled: hasPermission('*'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Access Control & Security Settings</h1>
        <p className="text-sm text-slate-500">Current session scope, role permission matrix, and facility access boundaries</p>
      </div>

      {user && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Active Session Profile</h2>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <span className="text-xs text-slate-500">User</span>
              <p className="font-semibold">
                {user.firstName} {user.lastName} ({user.email})
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500">Roles</span>
              <p className="font-semibold">{user.roles.join(', ')}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500">PO Approval Limit</span>
              <p className="font-semibold">${user.approvalLimit.toLocaleString()}</p>
            </div>
          </div>
        </div>
      )}

      {users?.data && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Organization Users</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Name</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Roles</th>
                  <th className="py-2">Approval Limit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.data.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 font-semibold">
                      {u.firstName} {u.lastName}
                    </td>
                    <td className="py-2">{u.email}</td>
                    <td className="py-2">{u.roles.join(', ')}</td>
                    <td className="py-2">${u.approvalLimit.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">RBAC Permission Matrix</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {(roles?.data ?? []).map((r) => (
            <div key={r.name} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-mono text-xs font-bold text-slate-900">{r.name}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {r.permissions.map((p) => (
                  <span key={p} className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 border border-slate-200">
                    {p}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
