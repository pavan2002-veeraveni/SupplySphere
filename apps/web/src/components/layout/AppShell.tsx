'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DollarSign,
  Factory,
  FileSpreadsheet,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/store/auth';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Suppliers', href: '/suppliers', icon: Users, permission: 'suppliers:read' },
  { label: 'Procurement', href: '/procurement', icon: ClipboardList, permission: 'procurement:read' },
  { label: 'Purchase Orders', href: '/purchase-orders', icon: ShoppingCart, permission: 'purchase_orders:read' },
  { label: 'Goods Receipts', href: '/goods-receipts', icon: PackageCheck, permission: 'goods_receipts:read' },
  { label: 'Inventory', href: '/inventory', icon: Boxes, permission: 'inventory:read' },
  { label: 'Warehouses', href: '/warehouses', icon: Warehouse, permission: 'warehouses:read' },
  { label: 'Materials', href: '/materials', icon: FileSpreadsheet, permission: 'materials:read' },
  { label: 'BOM', href: '/bom', icon: GitBranch, permission: 'bom:read' },
  { label: 'MRP Planning', href: '/planning', icon: Activity, permission: 'planning:read' },
  { label: 'Work Orders', href: '/work-orders', icon: Factory, permission: 'work_orders:read' },
  { label: 'Production', href: '/production', icon: CheckSquare, permission: 'production:read' },
  { label: 'Quality', href: '/quality', icon: ShieldCheck, permission: 'quality:read' },
  { label: 'Dispatch', href: '/dispatch', icon: Truck, permission: 'dispatch:read' },
  { label: 'Finance', href: '/finance', icon: DollarSign, permission: 'finance:read' },
  { label: 'Analytics', href: '/analytics', icon: BarChart3, permission: 'analytics:read' },
  { label: 'Integrations', href: '/integrations', icon: Plug, permission: 'integrations:read' },
  { label: 'Audit Logs', href: '/audit-logs', icon: History, permission: 'audit:read' },
  { label: 'Settings', href: '/settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');

  const { data: notifRes } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiRequest<Array<{ id: string; title: string; message: string; severity: string; read: boolean }>>('/notifications'),
    enabled: Boolean(user),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => apiRequest(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const visibleNav = useMemo(() => {
    return NAV_ITEMS.filter((item) => {
      if (!item.permission) return true;
      if (item.href === '/suppliers' && hasPermission('supplier_portal:read')) return true;
      if (item.href === '/purchase-orders' && hasPermission('purchase_orders:read_own')) return true;
      return hasPermission(item.permission);
    });
  }, [hasPermission]);

  const unreadCount = (notifRes?.data ?? []).filter((n) => !n.read).length;

  const breadcrumbs = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    return parts.map((p, idx) => ({
      label: p.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      href: '/' + parts.slice(0, idx + 1).join('/'),
    }));
  }, [pathname]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalQuery.trim().toLowerCase();
    if (!q) return;
    const match = visibleNav.find((n) => n.label.toLowerCase().includes(q));
    if (match) {
      router.push(match.href);
      setGlobalQuery('');
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-800 bg-slate-950 text-slate-100 transition-all duration-200 lg:static ${
          collapsed ? 'w-16' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
          {!collapsed && (
            <Link href="/dashboard" className="flex items-center gap-2 font-bold tracking-tight text-white">
              <Factory className="h-5 w-5 text-sky-400" />
              <span>SupplySphere</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:block"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-2">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3">
          {!collapsed && user && (
            <div className="mb-2 text-xs text-slate-400">
              <p className="truncate font-semibold text-slate-200">
                {user.firstName} {user.lastName}
              </p>
              <p className="truncate">{user.roles.join(', ')}</p>
            </div>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-sm text-slate-500 sm:flex">
              <Link href="/dashboard" className="hover:text-slate-900">
                SupplySphere
              </Link>
              {breadcrumbs.map((b) => (
                <React.Fragment key={b.href}>
                  <span>/</span>
                  <Link href={b.href} className="font-medium text-slate-800 hover:underline">
                    {b.label}
                  </Link>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleGlobalSearch} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Jump to module..."
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </form>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                    <span>Notifications</span>
                    <span>{unreadCount} unread</span>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {(notifRes?.data ?? []).slice(0, 6).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-lg border p-2.5 text-xs ${
                          n.read ? 'border-slate-100 bg-slate-50' : 'border-sky-200 bg-sky-50/50'
                        }`}
                      >
                        <p className="font-semibold text-slate-900">{n.title}</p>
                        <p className="mt-0.5 text-slate-600">{n.message}</p>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => markRead.mutate(n.id)}
                            className="mt-1 font-medium text-sky-700 hover:underline"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {user && (
              <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs sm:flex">
                <span className="font-semibold text-slate-900">{user.email}</span>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
