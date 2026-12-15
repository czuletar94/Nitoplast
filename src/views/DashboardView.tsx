import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Factory,
  Truck,
  Wallet,
} from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { formatCOP, formatDateTime, formatNumber } from '../utils/format';
import { OrderStatusBadge, DeliveryStatusBadge } from '../components/StatusIndicator';

interface DashboardViewProps {
  onOpenNewOrder: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onOpenNewOrder }) => {
  const { state, setActiveView } = useNitoplast();

  const activeOrders = state.orders.filter(
    (o) => o.estado !== 'Cancelado' && o.estado !== 'Finalizado'
  );
  const totalReceivable = state.orders
    .filter((o) => o.estado !== 'Cancelado')
    .reduce((sum, o) => sum + Math.max(0, o.total - o.totalPagado), 0);

  const totalSales = state.orders
    .filter((o) => o.estado !== 'Cancelado')
    .reduce((sum, o) => sum + o.total, 0);

  const activeOps = state.productionOrders.filter(
    (op) => op.estado !== 'Completada' && op.estado !== 'Cancelada'
  );

  const lowStockProducts = state.products.filter(
    (p) => p.estado === 'Activo' && p.stockFisico - p.stockReservado <= p.stockMinimo
  );

  const pendingDeliveries = state.deliveries.filter(
    (d) => d.estado !== 'Entregado' && d.estado !== 'Cancelado'
  );

  const totalDefectiveUnits = state.products.reduce((sum, p) => sum + p.stockDefectuoso, 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Indicadores clave de operación">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Pedidos en Curso</span>
              <Boxes className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {activeOrders.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Facturación acumulada: {formatCOP(totalSales)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Órdenes de Producción Activas</span>
              <Factory className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {activeOps.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {activeOps.filter((op) => op.operariosAdicionalesSolicitados).length} con solicitud de apoyo
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Entregas y Recogidas Pendientes</span>
              <Truck className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {pendingDeliveries.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {pendingDeliveries.filter((d) => d.estado === 'En proceso de envío').length} en ruta actual
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Saldo por Cobrar</span>
              <Wallet className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {formatCOP(totalReceivable)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Merma acumulada por reciclar: {formatNumber(totalDefectiveUnits)} uds
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Active Orders (2 cols) */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Pedidos Activos Recientes</h2>
              <p className="text-xs text-slate-500">
                Trazabilidad comercial, modalidad y saldo de cobro
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
              >
                + Nuevo Pedido
              </button>
              <button
                type="button"
                onClick={() => setActiveView('orders')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                <span>Ver todos</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Código</th>
                  <th className="px-5 py-3">Cliente</th>
                  <th className="px-5 py-3">Modalidad</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.orders.slice(0, 6).map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {order.codigo}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{order.clienteNombre}</div>
                      <div className="text-xs text-slate-500">
                        {order.canal} · {order.condicionPago}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {order.modalidadEntrega}
                    </td>
                    <td className="px-5 py-3">
                      <OrderStatusBadge status={order.estado} />
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCOP(order.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Operational Alerts (1 col) */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Alertas de Planta e Inventario</h2>
            <button
              type="button"
              onClick={() => setActiveView('inventory')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              Ir a inventario
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {lowStockProducts.length === 0 && activeOps.length === 0 && (
              <div className="px-5 py-8 text-center text-sm text-slate-500">
                No hay alertas críticas de inventario en este momento.
              </div>
            )}

            {activeOps
              .filter((op) => op.operariosAdicionalesSolicitados || op.prioridad === 'Alta')
              .map((op) => (
                <div key={op.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {op.codigo} · {op.estado}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveView('production')}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                    >
                      Gestionar
                    </button>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900">{op.productoNombre}</div>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    Avance: {formatNumber(op.unidadesAprobadas)} / {formatNumber(op.cantidadSolicitada)} uds
                    {op.operariosAdicionalesSolicitados ? ' · Operario adicional solicitado' : ''}
                  </div>
                </div>
              ))}

            {lowStockProducts.map((prod) => {
              const libre = prod.stockFisico - prod.stockReservado;
              return (
                <div key={prod.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-red-700">
                      Stock libre bajo · {prod.codigo}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Libre: {formatNumber(libre)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900">{prod.nombre}</div>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    Mínimo recomendado: {formatNumber(prod.stockMinimo)} uds (Físico:{' '}
                    {formatNumber(prod.stockFisico)} / Reservado: {formatNumber(prod.stockReservado)})
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Row: Pending Deliveries & Recent Kardex */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Despachos y Recogidas</h2>
            <button
              type="button"
              onClick={() => setActiveView('deliveries')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>Ver entregas</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingDeliveries.slice(0, 4).map((del) => (
              <div key={del.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">{del.codigo}</span>
                    <span>·</span>
                    <span>{del.pedidoCodigo}</span>
                    <span>·</span>
                    <span>{del.modalidad}</span>
                  </div>
                  <div className="mt-0.5 truncate text-sm font-medium text-slate-900">
                    {del.clienteNombre}
                  </div>
                  <div className="truncate text-xs text-slate-500">{del.direccion}</div>
                </div>
                <DeliveryStatusBadge status={del.estado} />
              </div>
            ))}
            {pendingDeliveries.length === 0 && (
              <div className="px-5 py-8 text-center text-sm text-slate-500">
                No hay entregas pendientes en cola.
              </div>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Últimos Movimientos de Inventario</h2>
            <button
              type="button"
              onClick={() => setActiveView('inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>Kardex completo</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {state.movements.slice(0, 5).map((mov) => (
              <div key={mov.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{mov.tipo}</span>
                    <span>·</span>
                    <span className="font-mono">{mov.referencia}</span>
                    <span>·</span>
                    <span>{formatDateTime(mov.fecha)}</span>
                  </div>
                  <div className="mt-0.5 truncate text-sm font-medium text-slate-900">
                    {mov.productoNombre}
                  </div>
                </div>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                    mov.cantidad >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {mov.cantidad > 0 ? `+${formatNumber(mov.cantidad)}` : formatNumber(mov.cantidad)} uds
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
