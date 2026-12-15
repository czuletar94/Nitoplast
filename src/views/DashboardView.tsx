import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Factory,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { isActiveProductionStatus, useNitoplast } from '../context/NitoplastContext';
import { formatCOP, formatDateTime, formatNumber } from '../utils/format';
import { OrderStatusBadge, DeliveryStatusBadge } from '../components/StatusIndicator';

interface DashboardViewProps {
  onOpenNewOrder: () => void;
  onInspectOrder: (orderId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onOpenNewOrder,
  onInspectOrder,
}) => {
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

  const activeOps = state.productionOrders.filter((op) => isActiveProductionStatus(op.estado));
  const pendingQcOps = activeOps.filter((op) => op.estado === 'Pendiente Control de Calidad');

  const lowStockProducts = state.products.filter(
    (p) => p.estado === 'Activo' && Math.max(0, p.stockFisico - p.stockReservado) <= p.stockMinimo
  );

  // Orders with inventory deficit that do NOT yet have an active Production Order covering them
  const ordersNeedingProduction = state.orders
    .filter((o) => o.estado === 'Confirmado' || o.estado === 'En Producción')
    .map((o) => {
      const deficits = o.items
        .map((it) => {
          const pendingNeed = Math.max(0, it.cantidad - it.cantidadReservada);
          if (pendingNeed <= 0) return null;
          const prod = state.products.find((p) => p.id === it.productoId);
          const stockLibre = prod ? Math.max(0, prod.stockFisico - prod.stockReservado) : 0;
          const coveredByOp = state.productionOrders
            .filter(
              (op) =>
                op.pedidoId === o.id &&
                op.productoId === it.productoId &&
                isActiveProductionStatus(op.estado)
            )
            .reduce((sum, op) => sum + op.cantidadSolicitada, 0);
          const uncovered = Math.max(0, pendingNeed - stockLibre - coveredByOp);
          return uncovered > 0 ? { codigo: it.productoCodigo, missing: uncovered } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (deficits.length === 0) return null;
      return { order: o, deficits };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const pendingDeliveries = state.deliveries.filter(
    (d) => d.estado !== 'Entregado' && d.estado !== 'Cancelado'
  );

  const totalDefectiveUnits = state.products.reduce((sum, p) => sum + p.stockDefectuoso, 0);

  const hasAlerts =
    activeOps.length > 0 || lowStockProducts.length > 0 || ordersNeedingProduction.length > 0;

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
              {pendingQcOps.length} pendiente(s) de Control de Calidad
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
                  <tr
                    key={order.id}
                    onClick={() => onInspectOrder(order.id)}
                    className="cursor-pointer hover:bg-slate-50/70"
                  >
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

                {state.orders.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                      No hay pedidos registrados. Cree clientes y productos para iniciar operación,
                      o cargue datos de prueba desde Configuración.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Synchronized Right Panel: Alertas de Planta e Inventario */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Alertas de Planta e Inventario
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('inventory')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              Inventario
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {!hasAlerts && (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                Sin alertas operativas pendientes en planta ni inventario.
              </div>
            )}

            {/* 1. Pedidos con déficit de inventario sin OP activa */}
            {ordersNeedingProduction.map(({ order, deficits }) => (
              <div key={`def-${order.id}`} className="bg-red-50/40 px-5 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>Pedido sin OP · {order.codigo}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectOrder(order.id)}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                  >
                    Gestionar
                  </button>
                </div>
                <div className="mt-1 text-sm font-medium text-slate-900">
                  {order.clienteNombre}
                </div>
                <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                  Faltante sin cubrir:{' '}
                  {deficits.map((d) => `${d.codigo} (${formatNumber(d.missing)} uds)`).join(', ')}
                </div>
              </div>
            ))}

            {/* 2. Órdenes pendientes de Control de Calidad o en producción activa */}
            {activeOps.map((op) => {
              const isQc = op.estado === 'Pendiente Control de Calidad';
              return (
                <div key={op.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        isQc ? 'text-amber-700' : 'text-blue-700'
                      }`}
                    >
                      {isQc ? (
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Factory className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {op.codigo} · {op.estado}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveView('production')}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                    >
                      {isQc ? 'Inspeccionar' : 'Ver orden'}
                    </button>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900">{op.productoNombre}</div>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    Cantidad: {formatNumber(op.cantidadSolicitada)} uds ·{' '}
                    {op.pedidoCodigo ? `Pedido ${op.pedidoCodigo}` : 'Reposición'}
                  </div>
                </div>
              );
            })}

            {/* 3. Productos con Stock Libre Real debajo del mínimo recomendado */}
            {lowStockProducts.map((prod) => {
              const libre = Math.max(0, prod.stockFisico - prod.stockReservado);
              return (
                <div key={prod.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-red-700">
                      Stock libre bajo · {prod.codigo}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Mín: {formatNumber(prod.stockMinimo)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900">{prod.nombre}</div>
                  <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    Físico: <strong>{formatNumber(prod.stockFisico)}</strong> · Reservado:{' '}
                    <strong>{formatNumber(prod.stockReservado)}</strong> · Libre real:{' '}
                    <strong className="text-red-700">{formatNumber(libre)}</strong> uds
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
            <h2 className="text-base font-semibold text-slate-900">
              Últimos Movimientos de Inventario
            </h2>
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
                  {mov.cantidad > 0 ? `+${formatNumber(mov.cantidad)}` : formatNumber(mov.cantidad)}{' '}
                  uds
                </span>
              </div>
            ))}
            {state.movements.length === 0 && (
              <div className="px-5 py-8 text-center text-sm text-slate-500">
                Aún no se han registrado movimientos de inventario.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
