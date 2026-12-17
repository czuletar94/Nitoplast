import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Factory,
  Play,
  Plus,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { isActiveProductionStatus, useNitoplast } from '../context/NitoplastContext';
import { OPERATORS_LIST } from '../data/seedData';
import { Modal } from '../components/Modal';
import { ProductionStatusBadge } from '../components/StatusIndicator';
import { formatDate, formatNumber } from '../utils/format';

export const ProductionView: React.FC = () => {
  const {
    state,
    activeRole,
    createProductionOrder,
    startProductionOrder,
    finishProductionOrder,
    cancelProductionOrder,
    toggleAdditionalOperators,
  } = useNitoplast();

  const [statusFilter, setStatusFilter] = useState<'Activas' | 'Finalizadas' | 'Todas'>('Activas');
  const [operatorFilter, setOperatorFilter] = useState<string>('Todos');

  // Create replenishment OP modal
  const [createOpen, setCreateOpen] = useState(false);
  const [prodId, setProdId] = useState('');
  const [qty, setQty] = useState('1000');
  const [operario, setOperario] = useState(OPERATORS_LIST[0]);
  const [prioridad, setPrioridad] = useState<'Alta' | 'Normal'>('Normal');
  const [obs, setObs] = useState('');

  // Cancel OP confirmation
  const [confirmCancelOpId, setConfirmCancelOpId] = useState<string | null>(null);

  const activeCatalogProducts = state.products.filter((p) => p.estado === 'Activo');

  const handleCreateOp = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createProductionOrder({
      productoId: prodId,
      cantidadSolicitada: Number(qty),
      operarioAsignado: operario,
      prioridad,
      observaciones: obs,
    });
    if (res.ok) {
      setCreateOpen(false);
      setObs('');
    }
  };

  const filteredOps = state.productionOrders.filter((op) => {
    const matchStatus =
      statusFilter === 'Todas'
        ? true
        : statusFilter === 'Activas'
          ? isActiveProductionStatus(op.estado)
          : op.estado === 'Finalizada' || op.estado === 'Cancelada';
    const matchOp = operatorFilter === 'Todos' || op.operarioAsignado === operatorFilter;
    return matchStatus && matchOp;
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: 'Activas', label: 'Activas' },
                { id: 'Finalizadas', label: 'Finalizadas / Canceladas' },
                { id: 'Todas', label: 'Todas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-600 focus:outline-none"
          >
            <option value="Todos">Todos los operarios</option>
            {OPERATORS_LIST.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
        </div>

        {activeRole === 'Propietaria' && (
          <button
            type="button"
            disabled={activeCatalogProducts.length === 0}
            onClick={() => {
              setProdId(activeCatalogProducts[0]?.id || '');
              setQty('1000');
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva Orden de Reposición</span>
          </button>
        )}
      </div>

      {/* Production Orders List */}
      <div className="grid grid-cols-1 gap-4">
        {filteredOps.map((op) => {
          const isActive = isActiveProductionStatus(op.estado);

          return (
            <div
              key={op.id}
              className="rounded-xl border border-slate-200 bg-white p-5 transition-colors"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-900">{op.codigo}</span>
                    <span>·</span>
                    <ProductionStatusBadge status={op.estado} />
                    <span>·</span>
                    <span>
                      {op.pedidoCodigo ? `Pedido ${op.pedidoCodigo}` : 'Reposición de inventario'}
                    </span>
                    <span>·</span>
                    <span
                      className={
                        op.prioridad === 'Alta' ? 'font-semibold text-red-700' : 'text-slate-600'
                      }
                    >
                      Prioridad {op.prioridad}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">
                    {op.productoNombre}{' '}
                    <span className="font-mono text-xs font-normal text-slate-500">
                      ({op.productoCodigo})
                    </span>
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span>
                      Cantidad a fabricar:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatNumber(op.cantidadSolicitada)} uds
                      </strong>
                    </span>
                    <span>
                      Operario: <strong className="text-slate-900">{op.operarioAsignado}</strong>
                    </span>
                    <span>
                      Plazo estimado: <strong>{formatDate(op.fechaLimiteEstimada)}</strong>
                    </span>
                    {op.operariosAdicionalesSolicitados && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Apoyo adicional solicitado</span>
                      </span>
                    )}
                  </div>

                  {op.estado === 'Finalizada' && (
                    <div className="text-xs font-semibold text-emerald-700 tabular-nums">
                      +{formatNumber(op.cantidadSolicitada)} uds ingresadas al inventario físico
                    </div>
                  )}

                  {op.observaciones && <p className="text-xs text-slate-500">{op.observaciones}</p>}
                </div>

                {/* Right Actions */}
                {isActive && (
                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    {/* Pendiente -> En Producción (exclusivo para Operario) */}
                    {op.estado === 'Pendiente' && activeRole === 'Operario' && (
                      <button
                        type="button"
                        onClick={() => startProductionOrder(op.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Iniciar Producción</span>
                      </button>
                    )}

                    {/* En Producción -> Finalizada (exclusivo para Operario) */}
                    {op.estado === 'En Producción' && activeRole === 'Operario' && (
                      <button
                        type="button"
                        onClick={() => finishProductionOrder(op.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Finalizar Producción</span>
                      </button>
                    )}

                    {activeRole === 'Propietaria' && (
                      <button
                        type="button"
                        onClick={() => toggleAdditionalOperators(op.id)}
                        title="Solicitar operarios adicionales por proximidad de plazo"
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium whitespace-nowrap ${
                          op.operariosAdicionalesSolicitados
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>{op.operariosAdicionalesSolicitados ? 'Apoyo activo' : 'Pedir apoyo'}</span>
                      </button>
                    )}

                    {activeRole === 'Propietaria' &&
                      (confirmCancelOpId === op.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              cancelProductionOrder(op.id);
                              setConfirmCancelOpId(null);
                            }}
                            className="rounded-lg bg-red-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelOpId(null)}
                            className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelOpId(op.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                          title="Cancelar orden de producción"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Cancelar</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filteredOps.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center">
            <Factory className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">
              No hay órdenes de producción para el filtro seleccionado.
            </p>
          </div>
        )}
      </div>

      {/* New Replenishment OP Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nueva Orden de Producción (Reposición)"
        subtitle="Fabricación para mantener existencias habituales de bolsas o rollos en bodega."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateOp} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Producto *</label>
            <select
              required
              value={prodId}
              onChange={(e) => setProdId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {activeCatalogProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} — {p.nombre} (Cap: {formatNumber(p.capacidadDiaria)}/día)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Cantidad *</label>
              <input
                type="number"
                min={1}
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Operario asignado *
              </label>
              <select
                value={operario}
                onChange={(e) => setOperario(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {OPERATORS_LIST.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Prioridad</label>
              <select
                value={prioridad}
                onChange={(e) => setPrioridad(e.target.value as 'Alta' | 'Normal')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="Normal">Normal</option>
                <option value="Alta">Alta</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Observaciones</label>
            <textarea
              rows={2}
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Ej. Reposición preventiva fin de semana."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Emitir Orden de Producción
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
