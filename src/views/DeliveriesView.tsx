import React, { useState } from 'react';
import { CheckCircle2, MapPin, Phone, Truck } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { DRIVERS_LIST, VEHICLES_LIST } from '../data/seedData';
import { Modal } from '../components/Modal';
import { DeliveryStatusBadge } from '../components/StatusIndicator';
import { Delivery, DeliveryStatus } from '../types/nitoplast';
import {
  formatCOP,
  formatDateTime,
  toLocalDateTimeInputValue,
} from '../utils/format';

const DELIVERY_TABS: ('Activas' | DeliveryStatus | 'Todas')[] = [
  'Activas',
  'En proceso de envío',
  'En espera de recogida',
  'Entregado',
];

export const DeliveriesView: React.FC = () => {
  const { state, activeRole, dispatchDelivery, confirmDelivery } = useNitoplast();
  const [tab, setTab] = useState<'Activas' | DeliveryStatus | 'Todas'>('Activas');

  // Dispatch modal
  const [dispatchTarget, setDispatchTarget] = useState<Delivery | null>(null);
  const [driver, setDriver] = useState(DRIVERS_LIST[0]);
  const [vehicle, setVehicle] = useState(VEHICLES_LIST[0]);
  const [scheduledAt, setScheduledAt] = useState(toLocalDateTimeInputValue());

  // Confirm delivery modal
  const [confirmTarget, setConfirmTarget] = useState<Delivery | null>(null);
  const [deliveredAt, setDeliveredAt] = useState(toLocalDateTimeInputValue());
  const [receiverName, setReceiverName] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');

  const openConfirmModal = (del: Delivery) => {
    setConfirmTarget(del);
    setDeliveredAt(toLocalDateTimeInputValue());
    setReceiverName(del.clienteNombre);
    setDeliveryNotes('');
  };

  const handleDispatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchTarget) return;
    const res = dispatchDelivery(
      dispatchTarget.id,
      driver,
      vehicle,
      new Date(scheduledAt).toISOString()
    );
    if (res.ok) {
      setDispatchTarget(null);
    }
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    const res = confirmDelivery(
      confirmTarget.id,
      deliveredAt,
      receiverName,
      deliveryNotes
    );
    if (res.ok) {
      setConfirmTarget(null);
    }
  };

  const visibleTabs =
    activeRole === 'Repartidor'
      ? DELIVERY_TABS.filter((t) => t !== 'En espera de recogida')
      : DELIVERY_TABS;
  const effectiveTab =
    activeRole === 'Repartidor' && tab === 'En espera de recogida' ? 'Activas' : tab;

  const filteredDeliveries = state.deliveries.filter((d) => {
    if (activeRole === 'Repartidor' && d.modalidad !== 'Envío a domicilio') {
      return false;
    }
    if (effectiveTab === 'Todas') return true;
    if (effectiveTab === 'Activas') return d.estado !== 'Entregado' && d.estado !== 'Cancelado';
    return d.estado === effectiveTab;
  });

  return (
    <div className="space-y-5">
      {/* Filter Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
        {visibleTabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              effectiveTab === t
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Deliveries Cards/Grid */}
      <div className="grid grid-cols-1 gap-4">
        {filteredDeliveries.map((del) => {
          const linkedOrder = state.orders.find((o) => o.id === del.pedidoId);
          const saldo = linkedOrder
            ? Math.max(0, linkedOrder.total - linkedOrder.totalPagado)
            : 0;

          return (
            <div key={del.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-900">{del.codigo}</span>
                    <span>·</span>
                    <span className="font-mono text-slate-700">{del.pedidoCodigo}</span>
                    <span>·</span>
                    <DeliveryStatusBadge status={del.estado} />
                    <span>·</span>
                    <span className="font-medium text-slate-700">{del.modalidad}</span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">{del.clienteNombre}</h3>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{del.direccion}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{del.telefono}</span>
                    </span>
                  </div>

                  {del.conductorAsignado && (
                    <div className="text-xs text-slate-600">
                      Conductor: <strong className="text-slate-900">{del.conductorAsignado}</strong> ·{' '}
                      {del.vehiculo}
                    </div>
                  )}

                  {del.estado === 'Entregado' && del.fechaHoraEntrega && (
                    <div className="text-xs text-emerald-700 font-medium">
                      Entregado el {formatDateTime(del.fechaHoraEntrega)} · Recibió:{' '}
                      {del.receptorNombre}
                    </div>
                  )}

                  {del.observaciones &&
                    !del.observaciones
                      .toLowerCase()
                      .includes('listo para entrega tras cobertura de inventario') && (
                      <p className="text-xs text-slate-500">{del.observaciones}</p>
                    )}
                </div>

                {/* Right Financial Notice & Actions */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
                  {linkedOrder && saldo > 0 && del.estado !== 'Cancelado' && (
                    <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 tabular-nums">
                      Saldo pendiente: <strong className="font-mono">{formatCOP(saldo)}</strong> (
                      {linkedOrder.condicionPago})
                    </div>
                  )}

                  {del.estado === 'En proceso de envío' &&
                    !del.conductorAsignado &&
                    activeRole === 'Propietaria' && (
                      <button
                        type="button"
                        onClick={() => {
                          setDispatchTarget(del);
                          setDriver(DRIVERS_LIST[0]);
                          setVehicle(VEHICLES_LIST[0]);
                          setScheduledAt(toLocalDateTimeInputValue());
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Truck className="h-3.5 w-3.5 text-blue-700" />
                        <span>Asignar Conductor</span>
                      </button>
                    )}

                  {((del.estado === 'En proceso de envío' && activeRole === 'Repartidor') ||
                    del.estado === 'En espera de recogida') && (
                    <button
                      type="button"
                      onClick={() => openConfirmModal(del)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Confirmar Entrega</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filteredDeliveries.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center">
            <Truck className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">
              No hay despachos o recogidas en esta bandeja.
            </p>
          </div>
        )}
      </div>

      {/* Dispatch Modal */}
      <Modal
        open={Boolean(dispatchTarget)}
        onClose={() => setDispatchTarget(null)}
        title={dispatchTarget ? `Asignar Despacho — ${dispatchTarget.codigo}` : ''}
        subtitle={dispatchTarget ? `${dispatchTarget.clienteNombre} · ${dispatchTarget.direccion}` : ''}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleDispatchSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Conductor *</label>
            <select
              value={driver}
              onChange={(e) => setDriver(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {DRIVERS_LIST.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Vehículo *</label>
            <select
              value={vehicle}
              onChange={(e) => setVehicle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {VEHICLES_LIST.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Fecha y hora programada *
            </label>
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setDispatchTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Iniciar Envío
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delivery Modal (with Exact Date and Time) */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title={confirmTarget ? `Confirmar Entrega — ${confirmTarget.codigo}` : ''}
        subtitle="Al confirmar se descargará el inventario físico reservado del pedido."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleConfirmSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Fecha y hora exacta de entrega *
            </label>
            <input
              type="datetime-local"
              required
              value={deliveredAt}
              onChange={(e) => setDeliveredAt(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nombre de quien recibe *
            </label>
            <input
              type="text"
              required
              value={receiverName}
              onChange={(e) => setReceiverName(e.target.value)}
              placeholder="Ej. Jefe de Bodega / Titular"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Notas de entrega
            </label>
            <textarea
              rows={2}
              value={deliveryNotes}
              onChange={(e) => setDeliveryNotes(e.target.value)}
              placeholder="Novedades de recepción o comprobante..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setConfirmTarget(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Confirmar Entrega Realizada
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
