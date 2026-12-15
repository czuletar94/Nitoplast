import React, { useState } from 'react';
import {
  Boxes,
  ClipboardList,
  CreditCard,
  Factory,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  Settings,
  Truck,
  Users,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { getAllowedViewsForRole, useNitoplast } from '../context/NitoplastContext';
import { UserRole, ViewId } from '../types/nitoplast';

interface NavItem {
  id: ViewId;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
  { id: 'orders', label: 'Pedidos', icon: <ClipboardList className="h-4 w-4 shrink-0" /> },
  { id: 'clients', label: 'Clientes', icon: <Users className="h-4 w-4 shrink-0" /> },
  { id: 'products', label: 'Productos', icon: <Package className="h-4 w-4 shrink-0" /> },
  { id: 'inventory', label: 'Inventario y Mermas', icon: <Boxes className="h-4 w-4 shrink-0" /> },
  { id: 'production', label: 'Órdenes de Producción', icon: <Factory className="h-4 w-4 shrink-0" /> },
  { id: 'deliveries', label: 'Entregas', icon: <Truck className="h-4 w-4 shrink-0" /> },
  { id: 'billing', label: 'Pagos y Facturación', icon: <CreditCard className="h-4 w-4 shrink-0" /> },
  { id: 'settings', label: 'Configuración', icon: <Settings className="h-4 w-4 shrink-0" /> },
];

const VIEW_TITLES: Record<ViewId, string> = {
  dashboard: 'Panel Operativo',
  orders: 'Gestión de Pedidos',
  clients: 'Directorio de Clientes',
  products: 'Catálogo de Productos',
  inventory: 'Inventario, Materia Prima y Mermas',
  production: 'Órdenes de Producción',
  deliveries: 'Entregas y Despachos',
  billing: 'Pagos, Abonos y Facturación',
  settings: 'Configuración del Sistema',
};

const ROLES: UserRole[] = ['Propietaria', 'Operario', 'Repartidor'];

interface LayoutProps {
  onQuickNewOrder: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ onQuickNewOrder, children }) => {
  const { activeRole, setActiveRole, activeView, setActiveView, state, toasts, dismissToast } =
    useNitoplast();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const allowedViews = getAllowedViewsForRole(activeRole);
  const visibleNavItems = NAV_ITEMS.filter((item) => allowedViews.includes(item.id));

  // Badge counts (real operational counts only, rendered cleanly as tabular numbers)
  const pendingOrdersCount = state.orders.filter(
    (o) => o.estado === 'Confirmado' || o.estado === 'En Producción'
  ).length;
  const activeOpsCount = state.productionOrders.filter(
    (op) => op.estado !== 'Completada' && op.estado !== 'Cancelada'
  ).length;
  const activeDeliveriesCount = state.deliveries.filter(
    (d) => d.estado !== 'Entregado' && d.estado !== 'Cancelado'
  ).length;

  const getCountForNav = (id: ViewId): number | null => {
    if (id === 'orders' && pendingOrdersCount > 0) return pendingOrdersCount;
    if (id === 'production' && activeOpsCount > 0) return activeOpsCount;
    if (id === 'deliveries' && activeDeliveriesCount > 0) return activeDeliveriesCount;
    return null;
  };

  const handleSelectNav = (id: ViewId) => {
    setActiveView(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
              NP
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              NITOPLAST S.A.S.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Navegación principal">
          {visibleNavItems.map((item) => {
            const isActive = activeView === item.id;
            const count = getCountForNav(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className={isActive ? 'text-emerald-700' : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {count !== null && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'font-semibold text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">Planta Aranjuez, Medellín</div>
          <div className="mt-0.5 tabular-nums">Cra 51C # 81-67 · 319 222 3958</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 no-print">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline whitespace-nowrap">
                {activeRole}
              </span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-display text-base font-semibold text-slate-900 sm:text-lg">
                {VIEW_TITLES[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Role Selector */}
            <div
              className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label="Selector de rol activo"
            >
              {ROLES.map((role) => {
                const active = activeRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setActiveRole(role)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>

            {activeRole === 'Propietaria' && (
              <button
                type="button"
                onClick={onQuickNewOrder}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-600 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Nuevo Pedido</span>
              </button>
            )}
          </div>
        </header>

        {/* Viewport Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2 no-print"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start gap-2.5 rounded-lg border bg-white px-4 py-3 text-sm shadow-lg ${
                toast.type === 'error'
                  ? 'border-red-200 text-red-900'
                  : toast.type === 'success'
                    ? 'border-emerald-200 text-slate-900'
                    : 'border-slate-200 text-slate-900'
              }`}
            >
              {toast.type === 'success' && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              )}
              {toast.type === 'error' && (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              {toast.type === 'info' && (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
              )}
              <span className="flex-1 text-xs leading-relaxed sm:text-sm">{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Cerrar notificación"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
