import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Eye,
  Factory,
  FileText,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { isActiveProductionStatus, useNitoplast } from '../context/NitoplastContext';
import { Modal } from '../components/Modal';
import { OrderStatusBadge } from '../components/StatusIndicator';
import {
  Order,
  OrderChannel,
  OrderStatus,
  PaymentCondition,
  PaymentMethod,
} from '../types/nitoplast';
import {
  computeEstimatedDays,
  formatCOP,
  formatDateTime,
  formatNumber,
  toLocalDateTimeInputValue,
} from '../utils/format';

interface OrdersViewProps {
  externalCreateOpen: boolean;
  onExternalCreateClose: () => void;
  externalInspectOrderId: string | null;
  onExternalInspectClear: () => void;
}

const STATUS_TABS: ('Todos' | OrderStatus)[] = [
  'Todos',
  'Confirmado',
  'En Producción',
  'Listo para Entrega',
  'En Despacho',
  'Pago Pendiente',
  'Finalizado',
  'Cancelado',
];

export const OrdersView: React.FC<OrdersViewProps> = ({
  externalCreateOpen,
  onExternalCreateClose,
  externalInspectOrderId,
  onExternalInspectClear,
}) => {
  const {
    state,
    createOrder,
    updateOrder,
    cancelOrder,
    generateProductionForOrder,
    setActiveView,
  } = useNitoplast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | OrderStatus>('Todos');

  const [createOpen, setCreateOpen] = useState(false);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [editOrderId, setEditOrderId] = useState<string | null>(null);

  // Create order form state
  const [clienteId, setClienteId] = useState('');
  const [fechaSolicitud, setFechaSolicitud] = useState(toLocalDateTimeInputValue());
  const [canal, setCanal] = useState<OrderChannel>('Presencial');
  const [condicionPago, setCondicionPago] = useState<PaymentCondition>('Contado');
  const [telefonoEntrega, setTelefonoEntrega] = useState('');
  const [direccionEntrega, setDireccionEntrega] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [items, setItems] = useState<{ productoId: string; cantidad: string }[]>([
    { productoId: '', cantidad: '500' },
  ]);
  const [generarProduccionFaltante, setGenerarProduccionFaltante] = useState(true);
  const [registrarPagoInicial, setRegistrarPagoInicial] = useState(false);
  const [pagoMonto, setPagoMonto] = useState('');
  const [pagoMetodo, setPagoMetodo] = useState<PaymentMethod>('Efectivo');
  const [pagoReferencia, setPagoReferencia] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Edit order form state
  const [editCondicionPago, setEditCondicionPago] = useState<PaymentCondition>('Contado');
  const [editTelefono, setEditTelefono] = useState('');
  const [editDireccion, setEditDireccion] = useState('');
  const [editObservaciones, setEditObservaciones] = useState('');
  const [editItems, setEditItems] = useState<{ productoId: string; cantidad: string }[]>([]);
  const [editGenerarOP, setEditGenerarOP] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);

  const activeProducts = state.products.filter((p) => p.estado === 'Activo');

  const resetCreateForm = () => {
    const defaultClient = state.clients[0];
    const defaultProd = activeProducts[0];
    setClienteId(defaultClient?.id || '');
    setTelefonoEntrega(defaultClient?.telefono || '');
    setDireccionEntrega(defaultClient?.direccion || '');
    setFechaSolicitud(toLocalDateTimeInputValue());
    setCanal('Presencial');
    setCondicionPago('Contado');
    setObservaciones('');
    setItems([{ productoId: defaultProd?.id || '', cantidad: '500' }]);
    setGenerarProduccionFaltante(true);
    setRegistrarPagoInicial(false);
    setPagoMonto('');
    setPagoMetodo('Efectivo');
    setPagoReferencia('');
    setFormError(null);
  };

  useEffect(() => {
    if (externalCreateOpen) {
      resetCreateForm();
      setCreateOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateOpen]);

  useEffect(() => {
    if (externalInspectOrderId) {
      setConfirmCancelId(null);
      setDetailOrderId(externalInspectOrderId);
      onExternalInspectClear();
    }
  }, [externalInspectOrderId, onExternalInspectClear]);

  const closeCreateModal = () => {
    setCreateOpen(false);
    onExternalCreateClose();
  };

  const handleClientChange = (newClientId: string) => {
    setClienteId(newClientId);
    const c = state.clients.find((cl) => cl.id === newClientId);
    if (c) {
      setTelefonoEntrega(c.telefono);
      setDireccionEntrega(c.direccion);
    }
  };

  const addItemRow = () => {
    const unused = activeProducts.find((p) => !items.some((it) => it.productoId === p.id));
    setItems((prev) => [
      ...prev,
      { productoId: unused?.id || activeProducts[0]?.id || '', cantidad: '100' },
    ]);
  };

  const removeItemRow = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateItemRow = (idx: number, field: 'productoId' | 'cantidad', value: string) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

  // Compute live availability & totals
  const aggregatedQtyMap = new Map<string, number>();
  for (const row of items) {
    const q = Math.max(0, Math.round(Number(row.cantidad) || 0));
    if (row.productoId && q > 0) {
      aggregatedQtyMap.set(row.productoId, (aggregatedQtyMap.get(row.productoId) ?? 0) + q);
    }
  }

  const availabilityLines = Array.from(aggregatedQtyMap.entries())
    .map(([prodId, qty]) => {
      const prod = state.products.find((p) => p.id === prodId);
      if (!prod) return null;
      const stockLibreReal = Math.max(0, prod.stockFisico - prod.stockReservado);
      const faltante = Math.max(0, qty - stockLibreReal);
      const queuedUnits = state.productionOrders
        .filter((op) => op.productoId === prod.id && isActiveProductionStatus(op.estado))
        .reduce((sum, op) => sum + op.cantidadSolicitada, 0);
      const estimatedDays =
        faltante > 0 ? computeEstimatedDays(faltante, prod.capacidadDiaria, queuedUnits) : 0;
      return {
        prod,
        qty,
        stockLibreReal,
        faltante,
        estimatedDays,
        lineSubtotal: qty * prod.precioUnitario,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const totalUnits = availabilityLines.reduce((sum, l) => sum + l.qty, 0);
  const subtotalCalculado = availabilityLines.reduce((sum, l) => sum + l.lineSubtotal, 0);
  const ivaCalculado = Math.round((subtotalCalculado * state.config.tasaIva) / 100);
  const totalCalculado = subtotalCalculado + ivaCalculado;
  const modalidadCalculada =
    totalCalculado >= state.config.umbralEnvioDomicilio
      ? 'Envío a domicilio'
      : 'Recogida en empresa';
  const hasAnyShortfall = availabilityLines.some((l) => l.faltante > 0);
  const maxEstimatedDays = availabilityLines.reduce(
    (max, l) => Math.max(max, l.estimatedDays),
    0
  );

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedItems = items.map((it) => ({
      productoId: it.productoId,
      cantidad: Number(it.cantidad),
    }));

    const res = createOrder({
      clienteId,
      fechaSolicitud: new Date(fechaSolicitud).toISOString(),
      canal,
      condicionPago,
      telefonoEntrega,
      direccionEntrega,
      observaciones,
      items: parsedItems,
      generarProduccionFaltante,
      pagoInicial:
        registrarPagoInicial && Number(pagoMonto) > 0
          ? {
              monto: Number(pagoMonto),
              metodoPago: pagoMetodo,
              referencia: pagoReferencia,
            }
          : undefined,
    });

    if (!res.ok) {
      setFormError(res.error || 'No se pudo registrar el pedido.');
      return;
    }
    closeCreateModal();
  };

  // Edit Order Helpers
  const editingOrder: Order | undefined = state.orders.find((o) => o.id === editOrderId);

  const openEditModal = (order: Order) => {
    const client = state.clients.find((c) => c.id === order.clienteId);
    const defaultAddress = order.direccionEntrega.startsWith('Planta NITOPLAST')
      ? client?.direccion || ''
      : order.direccionEntrega;

    setEditOrderId(order.id);
    setEditCondicionPago(order.condicionPago);
    setEditTelefono(order.telefonoEntrega);
    setEditDireccion(defaultAddress);
    setEditObservaciones(order.observaciones || '');
    setEditItems(
      order.items.map((it) => ({
        productoId: it.productoId,
        cantidad: String(it.cantidad),
      }))
    );
    setEditGenerarOP(true);
    setEditError(null);
  };

  const addEditItemRow = () => {
    const unused = activeProducts.find((p) => !editItems.some((it) => it.productoId === p.id));
    setEditItems((prev) => [
      ...prev,
      { productoId: unused?.id || activeProducts[0]?.id || '', cantidad: '100' },
    ]);
  };

  const removeEditItemRow = (idx: number) => {
    if (editItems.length <= 1) return;
    setEditItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateEditItemRow = (idx: number, field: 'productoId' | 'cantidad', value: string) => {
    setEditItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

  const editAggregatedMap = new Map<string, number>();
  for (const row of editItems) {
    const q = Math.max(0, Math.round(Number(row.cantidad) || 0));
    if (row.productoId && q > 0) {
      editAggregatedMap.set(row.productoId, (editAggregatedMap.get(row.productoId) ?? 0) + q);
    }
  }

  const editAvailabilityLines = editingOrder
    ? Array.from(editAggregatedMap.entries())
        .map(([prodId, qty]) => {
          const prod = state.products.find((p) => p.id === prodId);
          if (!prod) return null;
          const prevItem = editingOrder.items.find((it) => it.productoId === prodId);
          const unitPrice = prevItem ? prevItem.precioUnitario : prod.precioUnitario;
          const prevReserved = prevItem ? prevItem.cantidadReservada : 0;
          const isPreDelivery =
            editingOrder.estado !== 'Entregado' && editingOrder.estado !== 'Pago Pendiente';
          const effectiveFreeStock = isPreDelivery
            ? Math.max(0, prod.stockFisico - prod.stockReservado) + prevReserved
            : Math.max(0, prod.stockFisico - prod.stockReservado) + (prevItem?.cantidad || 0);
          const faltante = isPreDelivery ? Math.max(0, qty - effectiveFreeStock) : 0;
          const hasActiveOP = state.productionOrders.some(
            (op) =>
              op.pedidoId === editingOrder.id &&
              op.productoId === prod.id &&
              isActiveProductionStatus(op.estado)
          );
          const otherQueued = state.productionOrders
            .filter(
              (op) =>
                op.pedidoId !== editingOrder.id &&
                op.productoId === prod.id &&
                isActiveProductionStatus(op.estado)
            )
            .reduce((sum, op) => sum + op.cantidadSolicitada, 0);
          const estimatedDays =
            faltante > 0 ? computeEstimatedDays(faltante, prod.capacidadDiaria, otherQueued) : 0;
          return {
            prod,
            qty,
            effectiveFreeStock,
            faltante,
            hasActiveOP,
            estimatedDays,
            lineSubtotal: qty * unitPrice,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const editSubtotal = editAvailabilityLines.reduce((sum, l) => sum + l.lineSubtotal, 0);
  const editIva = Math.round((editSubtotal * state.config.tasaIva) / 100);
  const editTotal = editSubtotal + editIva;
  const editSaldoCalculado = editingOrder
    ? Math.max(0, editTotal - editingOrder.totalPagado)
    : 0;
  const editModalidadCalculada =
    editTotal >= state.config.umbralEnvioDomicilio
      ? 'Envío a domicilio'
      : 'Recogida en empresa';
  const editHasShortfallWithoutOP = editAvailabilityLines.some(
    (l) => l.faltante > 0 && !l.hasActiveOP
  );

  const handleSubmitEditOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    setEditError(null);

    const parsedItems = editItems.map((it) => ({
      productoId: it.productoId,
      cantidad: Number(it.cantidad),
    }));

    const res = updateOrder(editingOrder.id, {
      condicionPago: editCondicionPago,
      telefonoEntrega: editTelefono,
      direccionEntrega: editDireccion,
      observaciones: editObservaciones,
      items: parsedItems,
      generarProduccionFaltante: editGenerarOP,
    });

    if (!res.ok) {
      setEditError(res.error || 'No se pudo actualizar el pedido.');
      return;
    }
    setEditOrderId(null);
  };

  const filteredOrders = state.orders.filter((o) => {
    const matchStatus = statusFilter === 'Todos' || o.estado === statusFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      o.codigo.toLowerCase().includes(q) ||
      o.clienteNombre.toLowerCase().includes(q) ||
      o.items.some((it) => it.productoNombre.toLowerCase().includes(q));
    return matchStatus && matchQuery;
  });

  const detailOrder: Order | undefined = state.orders.find((o) => o.id === detailOrderId);

  // Compute uncovered deficit breakdown for detailOrder
  const detailUncoveredShortfalls = detailOrder
    ? detailOrder.items
        .map((it) => {
          const isOpenOrder =
            detailOrder.estado !== 'Cancelado' &&
            detailOrder.estado !== 'Finalizado' &&
            detailOrder.estado !== 'Entregado' &&
            detailOrder.estado !== 'Pago Pendiente';
          if (!isOpenOrder) return null;

          const pendingNeed = Math.max(0, it.cantidad - it.cantidadReservada);
          if (pendingNeed <= 0) return null;

          const prod = state.products.find((p) => p.id === it.productoId);
          const stockLibreReal = prod
            ? Math.max(0, prod.stockFisico - prod.stockReservado)
            : 0;
          const activeOpCovered = state.productionOrders
            .filter(
              (op) =>
                op.pedidoId === detailOrder.id &&
                op.productoId === it.productoId &&
                isActiveProductionStatus(op.estado)
            )
            .reduce((sum, op) => sum + op.cantidadSolicitada, 0);

          const faltanteSinCubrir = Math.max(0, pendingNeed - stockLibreReal - activeOpCovered);
          const cubribleConStock = Math.min(pendingNeed, stockLibreReal);
          if (faltanteSinCubrir <= 0 && cubribleConStock <= 0) return null;

          return {
            productoId: it.productoId,
            productoCodigo: it.productoCodigo,
            productoNombre: it.productoNombre,
            pendingNeed,
            stockLibreReal,
            activeOpCovered,
            faltanteSinCubrir,
            cubribleConStock,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const linkedOrderOPs = detailOrder
    ? state.productionOrders.filter((op) => op.pedidoId === detailOrder.id)
    : [];

  const canCreateFromOrder = detailUncoveredShortfalls.some(
    (s) => s.faltanteSinCubrir > 0 || s.cubribleConStock > 0
  );
  const needsProductionButtonLabel = detailUncoveredShortfalls.some(
    (s) => s.faltanteSinCubrir > 0
  )
    ? 'Crear Orden de Producción'
    : 'Reservar Stock Disponible';

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código de pedido, cliente o producto..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            resetCreateForm();
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Registrar Pedido</span>
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === tab
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Orders Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Pedido</th>
                <th className="px-5 py-3">Cliente y Canal</th>
                <th className="px-5 py-3">Modalidad</th>
                <th className="px-5 py-3 text-right">Unidades</th>
                <th className="px-5 py-3">Estado</th>
                <th className="px-5 py-3 text-right">Total</th>
                <th className="px-5 py-3 text-right">Saldo</th>
                <th className="px-5 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.map((order) => {
                const totalQty = order.items.reduce((s, it) => s + it.cantidad, 0);
                const saldo = Math.max(0, order.total - order.totalPagado);
                return (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {order.codigo}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatDateTime(order.fechaSolicitud)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">{order.clienteNombre}</div>
                      <div className="text-xs text-slate-500">
                        {order.canal} · {order.condicionPago}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                      {order.modalidadEntrega}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {formatNumber(totalQty)} uds
                    </td>
                    <td className="px-5 py-3.5">
                      <OrderStatusBadge status={order.estado} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCOP(order.total)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span
                        className={
                          saldo > 0 && order.estado !== 'Cancelado'
                            ? 'font-semibold text-amber-700'
                            : 'text-slate-500'
                        }
                      >
                        {order.estado === 'Cancelado' ? '—' : formatCOP(saldo)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmCancelId(null);
                          setDetailOrderId(order.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Gestionar</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No hay pedidos registrados para este filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Order Modal */}
      <Modal
        open={createOpen}
        onClose={closeCreateModal}
        title="Registrar Nuevo Pedido"
        subtitle={`Clasificación automática: valor total >= ${formatCOP(state.config.umbralEnvioDomicilio)} aplica Envío a domicilio; menor valor Recogida en empresa.`}
        maxWidthClass="max-w-3xl"
      >
        {state.clients.length === 0 || activeProducts.length === 0 ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <div className="font-semibold">Faltan datos base para crear pedidos</div>
                <p>
                  Asegúrese de tener al menos un cliente registrado y un producto activo en el
                  catálogo (o cargue los datos de prueba desde Configuración).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  closeCreateModal();
                  setActiveView(state.clients.length === 0 ? 'clients' : 'products');
                }}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {state.clients.length === 0 ? 'Ir a Clientes' : 'Ir a Productos'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitOrder} className="space-y-5">
            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{formError}</span>
              </div>
            )}

            {/* Client & Channel */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Cliente *</label>
                <select
                  required
                  value={clienteId}
                  onChange={(e) => handleClientChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  <option value="" disabled>
                    Seleccione un cliente...
                  </option>
                  {state.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.documentoNit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Fecha de solicitud *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={fechaSolicitud}
                  onChange={(e) => setFechaSolicitud(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Canal *</label>
                <select
                  value={canal}
                  onChange={(e) => setCanal(e.target.value as OrderChannel)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  <option value="Presencial">Presencial</option>
                  <option value="Teléfono / WhatsApp">Teléfono / WhatsApp</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Condición de pago *
                </label>
                <select
                  value={condicionPago}
                  onChange={(e) => setCondicionPago(e.target.value as PaymentCondition)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  <option value="Contado">Contado</option>
                  <option value="Contra entrega">Contra entrega</option>
                  <option value="Abonos">Abonos</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Teléfono de contacto *
                </label>
                <input
                  type="text"
                  required
                  value={telefonoEntrega}
                  onChange={(e) => setTelefonoEntrega(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {modalidadCalculada === 'Envío a domicilio' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Dirección de entrega (obligatoria para envío a domicilio) *
                </label>
                <input
                  type="text"
                  required
                  value={direccionEntrega}
                  onChange={(e) => setDireccionEntrega(e.target.value)}
                  placeholder="Dirección completa en Medellín / Área Metropolitana"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            {/* Items Builder */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Productos del Pedido</h3>
                <button
                  type="button"
                  onClick={addItemRow}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Agregar ítem</span>
                </button>
              </div>

              {items.map((row, idx) => (
                <div key={idx} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    value={row.productoId}
                    onChange={(e) => updateItemRow(idx, 'productoId', e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.codigo} — {p.nombre} ({formatCOP(p.precioUnitario)})
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      step={1}
                      required
                      value={row.cantidad}
                      onChange={(e) => updateItemRow(idx, 'cantidad', e.target.value)}
                      placeholder="Cant."
                      className="w-28 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                    />
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItemRow(idx)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        title="Quitar ítem"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Live Availability Check */}
            {availabilityLines.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Verificación de Stock Libre Real (Físico − Reservado)
                  </span>
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    Total: {formatNumber(totalUnits)} uds ({formatCOP(totalCalculado)}) · Modalidad:{' '}
                    <strong className="text-slate-900">{modalidadCalculada}</strong>
                  </span>
                </div>

                <div className="divide-y divide-slate-200">
                  {availabilityLines.map(({ prod, qty, stockLibreReal, faltante, estimatedDays }) => (
                    <div
                      key={prod.id}
                      className="flex flex-col gap-1 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-800">{prod.codigo}</span>{' '}
                        <span className="text-slate-700">· Solicitado: {formatNumber(qty)} uds</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 tabular-nums">
                        <span className="text-slate-500">
                          Físico: {formatNumber(prod.stockFisico)} · Reservado:{' '}
                          {formatNumber(prod.stockReservado)} · Libre real:{' '}
                          <strong className="text-slate-900">{formatNumber(stockLibreReal)}</strong>
                        </span>
                        {faltante === 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Disponible</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>
                              Faltan {formatNumber(faltante)} uds (~{estimatedDays} día(s) fab.)
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {hasAnyShortfall && (
                  <label className="flex items-start gap-2.5 border-t border-slate-200 pt-3 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generarProduccionFaltante}
                      onChange={(e) => setGenerarProduccionFaltante(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>
                      <strong>Generar Orden de Producción automáticamente</strong> por las unidades
                      faltantes (plazo estimado máximo: {maxEstimatedDays} día(s) según capacidad diaria).
                    </span>
                  </label>
                )}
              </div>
            )}

            {/* Optional Initial Payment */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={registrarPagoInicial}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRegistrarPagoInicial(checked);
                    if (checked && !pagoMonto) {
                      setPagoMonto(String(totalCalculado));
                    }
                  }}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Registrar pago o abono inicial ahora</span>
              </label>

              {registrarPagoInicial && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">Monto (COP)</label>
                    <input
                      type="number"
                      min={1}
                      max={totalCalculado}
                      value={pagoMonto}
                      onChange={(e) => setPagoMonto(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">Método</label>
                    <select
                      value={pagoMetodo}
                      onChange={(e) => setPagoMetodo(e.target.value as PaymentMethod)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="Efectivo">Efectivo</option>
                      <option value="Transferencia Bancolombia">Transferencia Bancolombia</option>
                      <option value="Nequi">Nequi</option>
                      <option value="Consignación">Consignación</option>
                      <option value="Datafono">Datafono</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-600">Referencia</label>
                    <input
                      type="text"
                      value={pagoReferencia}
                      onChange={(e) => setPagoReferencia(e.target.value)}
                      placeholder="Ej. TRF-001"
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Observations & Totals */}
            <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observaciones del pedido
                </label>
                <textarea
                  rows={2}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Indicaciones de empaque, horario o entrega..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-col justify-end space-y-1 text-right text-sm tabular-nums">
                <div className="text-xs text-slate-500">
                  Subtotal:{' '}
                  <span className="font-mono text-slate-800">{formatCOP(subtotalCalculado)}</span>
                </div>
                <div className="text-xs text-slate-500">
                  IVA ({state.config.tasaIva}%):{' '}
                  <span className="font-mono text-slate-800">{formatCOP(ivaCalculado)}</span>
                </div>
                <div className="text-base font-bold text-slate-900">
                  Total Pedido: <span className="font-mono">{formatCOP(totalCalculado)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={closeCreateModal}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {hasAnyShortfall && generarProduccionFaltante
                  ? 'Confirmar Pedido y Generar OP'
                  : 'Confirmar Pedido'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Order Detail Modal ("Gestionar") */}
      <Modal
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrderId(null)}
        title={detailOrder ? `Pedido ${detailOrder.codigo}` : ''}
        subtitle={
          detailOrder
            ? `${detailOrder.clienteNombre} · ${detailOrder.modalidadEntrega} · ${detailOrder.condicionPago}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {detailOrder && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <OrderStatusBadge status={detailOrder.estado} />
              <div className="text-xs text-slate-500">
                Solicitado el {formatDateTime(detailOrder.fechaSolicitud)} vía {detailOrder.canal}
              </div>
            </div>

            {/* Direct Shortfall Alert + One-Click Production Order Creation */}
            {canCreateFromOrder && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div className="flex-1 space-y-1.5 text-xs text-amber-950">
                    <div className="font-semibold">
                      Déficit de inventario sin cubrir por orden de producción activa
                    </div>
                    <ul className="space-y-1">
                      {detailUncoveredShortfalls.map((sf) => (
                        <li key={sf.productoId} className="tabular-nums">
                          <span className="font-mono font-semibold">{sf.productoCodigo}</span> —{' '}
                          {sf.productoNombre}:{' '}
                          {sf.faltanteSinCubrir > 0 ? (
                            <strong>faltan {formatNumber(sf.faltanteSinCubrir)} uds por fabricar</strong>
                          ) : (
                            <strong>
                              hay {formatNumber(sf.cubribleConStock)} uds en stock libre listas para
                              reservar
                            </strong>
                          )}
                          {' '}(Stock libre actual: {formatNumber(sf.stockLibreReal)} uds)
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => generateProductionForOrder(detailOrder.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <Factory className="h-3.5 w-3.5" />
                    <span>{needsProductionButtonLabel}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <span className="font-semibold text-slate-500">Dirección de entrega:</span>
                <div className="mt-0.5 text-slate-900">{detailOrder.direccionEntrega}</div>
              </div>
              <div>
                <span className="font-semibold text-slate-500">Teléfono de contacto:</span>
                <div className="mt-0.5 font-mono text-slate-900">{detailOrder.telefonoEntrega}</div>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-4 py-2.5">Producto</th>
                    <th className="px-4 py-2.5 text-right">Solicitado</th>
                    <th className="px-4 py-2.5 text-right">Reservado</th>
                    <th className="px-4 py-2.5 text-right">Faltante</th>
                    <th className="px-4 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailOrder.items.map((it) => {
                    const faltante = Math.max(0, it.cantidad - it.cantidadReservada);
                    return (
                      <tr key={it.productoId}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{it.productoNombre}</div>
                          <div className="font-mono text-slate-500">{it.productoCodigo}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(it.cantidad)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                          {formatNumber(it.cantidadReservada)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {detailOrder.estado === 'Entregado' ||
                          detailOrder.estado === 'Pago Pendiente' ||
                          detailOrder.estado === 'Finalizado'
                            ? '0'
                            : faltante > 0 ? (
                                <span className="font-semibold text-amber-700">
                                  {formatNumber(faltante)}
                                </span>
                              ) : (
                                '0'
                              )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCOP(it.subtotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {linkedOrderOPs.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <div className="font-semibold text-slate-700">
                  Órdenes de Producción Vinculadas
                </div>
                <div className="mt-1.5 space-y-1">
                  {linkedOrderOPs.map((op) => (
                    <div
                      key={op.id}
                      className="flex items-center justify-between text-slate-700 tabular-nums"
                    >
                      <span>
                        <strong className="font-mono">{op.codigo}</strong> · {op.productoNombre} (
                        {formatNumber(op.cantidadSolicitada)} uds)
                      </span>
                      <span className="font-semibold">{op.estado}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col items-end gap-1 text-xs tabular-nums">
              <div>
                Subtotal:{' '}
                <span className="font-mono font-medium">{formatCOP(detailOrder.subtotal)}</span>
              </div>
              <div>
                IVA ({detailOrder.tasaIva}%):{' '}
                <span className="font-mono font-medium">{formatCOP(detailOrder.iva)}</span>
              </div>
              <div className="text-sm font-bold text-slate-900">
                Total: <span className="font-mono">{formatCOP(detailOrder.total)}</span>
              </div>
              <div className="text-slate-600">
                Pagado:{' '}
                <span className="font-mono text-emerald-700">
                  {formatCOP(detailOrder.totalPagado)}
                </span>{' '}
                · Saldo:{' '}
                <span className="font-mono font-semibold text-amber-700">
                  {formatCOP(Math.max(0, detailOrder.total - detailOrder.totalPagado))}
                </span>
              </div>
            </div>

            {detailOrder.observaciones && (
              <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <strong className="text-slate-800">Observaciones:</strong> {detailOrder.observaciones}
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {detailOrder.estado !== 'Finalizado' && detailOrder.estado !== 'Cancelado' && (
                  <button
                    type="button"
                    onClick={() => openEditModal(detailOrder)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Editar Pedido</span>
                  </button>
                )}
                {detailOrder.estado !== 'Cancelado' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailOrderId(null);
                      setActiveView('billing');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Facturación y Pagos</span>
                  </button>
                )}
              </div>

              {detailOrder.estado !== 'Entregado' &&
                detailOrder.estado !== 'Pago Pendiente' &&
                detailOrder.estado !== 'Finalizado' &&
                detailOrder.estado !== 'Cancelado' && (
                  <div>
                    {confirmCancelId === detailOrder.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-red-700">¿Liberar reserva y cancelar?</span>
                        <button
                          type="button"
                          onClick={() => {
                            cancelOrder(detailOrder.id);
                            setConfirmCancelId(null);
                            setDetailOrderId(null);
                          }}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Sí, cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(detailOrder.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Cancelar Pedido</span>
                      </button>
                    )}
                  </div>
                )}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Order Modal */}
      <Modal
        open={Boolean(editingOrder)}
        onClose={() => setEditOrderId(null)}
        title={editingOrder ? `Editar Pedido ${editingOrder.codigo}` : ''}
        subtitle={
          editingOrder
            ? `${editingOrder.clienteNombre} · Recalculación automática de totales, saldo, reserva y producción.`
            : ''
        }
        maxWidthClass="max-w-3xl"
      >
        {editingOrder && (
          <form onSubmit={handleSubmitEditOrder} className="space-y-5">
            {editError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{editError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Condición de pago *
                </label>
                <select
                  value={editCondicionPago}
                  onChange={(e) => setEditCondicionPago(e.target.value as PaymentCondition)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  <option value="Contado">Contado</option>
                  <option value="Contra entrega">Contra entrega</option>
                  <option value="Abonos">Abonos</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Teléfono de contacto *
                </label>
                <input
                  type="text"
                  required
                  value={editTelefono}
                  onChange={(e) => setEditTelefono(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {editModalidadCalculada === 'Envío a domicilio' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Dirección de entrega (obligatoria para envío a domicilio) *
                </label>
                <input
                  type="text"
                  required
                  value={editDireccion}
                  onChange={(e) => setEditDireccion(e.target.value)}
                  placeholder="Dirección completa de entrega"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            {/* Edit Items Builder */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Productos y Cantidades</h3>
                <button
                  type="button"
                  onClick={addEditItemRow}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Agregar ítem</span>
                </button>
              </div>

              {editItems.map((row, idx) => {
                const selectableProducts = state.products.filter(
                  (p) => p.estado === 'Activo' || p.id === row.productoId
                );
                return (
                  <div key={idx} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <select
                      value={row.productoId}
                      onChange={(e) => updateEditItemRow(idx, 'productoId', e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                    >
                      {selectableProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.codigo} — {p.nombre} ({formatCOP(p.precioUnitario)})
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        required
                        value={row.cantidad}
                        onChange={(e) => updateEditItemRow(idx, 'cantidad', e.target.value)}
                        className="w-28 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
                      />
                      {editItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeEditItemRow(idx)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          title="Quitar ítem"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Stock & Production Sync Preview */}
            {editAvailabilityLines.length > 0 && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Reevaluación de Inventario, Producción y Modalidad
                  </span>
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    Modalidad:{' '}
                    <strong className="text-slate-900">{editModalidadCalculada}</strong> (umbral{' '}
                    {formatCOP(state.config.umbralEnvioDomicilio)})
                  </span>
                </div>

                <div className="divide-y divide-slate-200">
                  {editAvailabilityLines.map(
                    ({ prod, qty, effectiveFreeStock, faltante, hasActiveOP, estimatedDays }) => (
                      <div
                        key={prod.id}
                        className="flex flex-col gap-1 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <span className="font-mono font-semibold text-slate-800">
                            {prod.codigo}
                          </span>{' '}
                          <span className="text-slate-700">· Nuevo: {formatNumber(qty)} uds</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 tabular-nums">
                          <span className="text-slate-500">
                            Disp. para este pedido:{' '}
                            <strong className="text-slate-900">
                              {formatNumber(effectiveFreeStock)}
                            </strong>
                          </span>
                          {faltante === 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>
                                {hasActiveOP
                                  ? 'Cubierto (cancela OP activa)'
                                  : 'Cubierto por stock'}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              <span>
                                {hasActiveOP
                                  ? `OP ajustada a ${formatNumber(faltante)} uds (~${estimatedDays} d)`
                                  : `Faltan ${formatNumber(faltante)} uds (~${estimatedDays} d)`}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  )}
                </div>

                {editHasShortfallWithoutOP && (
                  <label className="flex cursor-pointer items-start gap-2.5 border-t border-slate-200 pt-3 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={editGenerarOP}
                      onChange={(e) => setEditGenerarOP(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>
                      <strong>Crear Orden de Producción automáticamente</strong> para cubrir las
                      nuevas unidades faltantes sin orden activa.
                    </span>
                  </label>
                )}
              </div>
            )}

            {/* Observations & Financial Recalculation */}
            <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observaciones
                </label>
                <textarea
                  rows={2}
                  value={editObservaciones}
                  onChange={(e) => setEditObservaciones(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-col justify-end space-y-1 text-right text-xs tabular-nums">
                <div className="text-slate-500">
                  Subtotal: <span className="font-mono text-slate-800">{formatCOP(editSubtotal)}</span>
                </div>
                <div className="text-slate-500">
                  IVA ({state.config.tasaIva}%):{' '}
                  <span className="font-mono text-slate-800">{formatCOP(editIva)}</span>
                </div>
                <div className="text-base font-bold text-slate-900">
                  Nuevo Total: <span className="font-mono">{formatCOP(editTotal)}</span>
                </div>
                <div className="text-slate-600">
                  Pagado:{' '}
                  <span className="font-mono text-emerald-700">
                    {formatCOP(editingOrder.totalPagado)}
                  </span>{' '}
                  · Nuevo Saldo:{' '}
                  <span className="font-mono font-semibold text-amber-700">
                    {formatCOP(editSaldoCalculado)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setEditOrderId(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Guardar Cambios del Pedido
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
