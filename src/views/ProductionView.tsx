import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Factory, Play, Plus, UserPlus } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { OPERATORS_LIST } from '../data/seedData';
import { Modal } from '../components/Modal';
import { ProductionStatusBadge } from '../components/StatusIndicator';
import { ProductionOrder, ProductionStatus } from '../types/nitoplast';
import { formatDate, formatNumber } from '../utils/format';

const NEXT_STAGE_MAP: Partial<Record<ProductionStatus, ProductionStatus>> = {
  Pendiente: 'En Extrusión',
  'En Extrusión': 'En Corte y Sellado',
  'En Corte y Sellado': 'Control de Calidad',
};

export const ProductionView: React.FC = () => {
  const {
    state,
    activeRole,
    createProductionOrder,
    advanceProductionOrder,
    reportProductionUnits,
    toggleAdditionalOperators,
  } = useNitoplast();

  const [statusFilter, setStatusFilter] = useState<'Activas' | 'Completadas' | 'Todas'>('Activas');
  const [operatorFilter, setOperatorFilter] = useState<string>('Todos');

  // Create replenishment OP modal
  const [createOpen, setCreateOpen] = useState(false);
  const [prodId, setProdId] = useState(state.products[0]?.id || '');
  const [qty, setQty] = useState('1000');
  const [operario, setOperario] = useState(OPERATORS_LIST[0]);
  const [prioridad, setPrioridad] = useState<'Alta' | 'Normal'>('Normal');
  const [obs, setObs] = useState('');

  // Report units modal
  const [reportOp, setReportOp] = useState<ProductionOrder | null>(null);
  const [approvedInput, setApprovedInput] = useState('0');
  const [defectiveInput, setDefectiveInput] = useState('0');
  const [markComplete, setMarkComplete] = useState(false);

  const openReportModal = (op: ProductionOrder) => {
    const remaining = Math.max(0, op.cantidadSolicitada - op.unidadesAprobadas);
    setReportOp(op);
    setApprovedInput(String(remaining));
    setDefectiveInput('0');
    setMarkComplete(true);
  };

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

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportOp) return;
    const res = reportProductionUnits(
      reportOp.id,
      Number(approvedInput),
      Number(defectiveInput),
      markComplete
    );
    if (res.ok) {
      setReportOp(null);
    }
  };

  const filteredOps = state.productionOrders.filter((op) => {
    const matchStatus =
      statusFilter === 'Todas'
        ? true
        : statusFilter === 'Activas'
          ? op.estado !== 'Completada' && op.estado !== 'Cancelada'
          : op.estado === 'Completada' || op.estado === 'Cancelada';
    const matchOp = operatorFilter === 'Todos' || op.operarioAsignado === operatorFilter;
    return matchStatus && matchOp;
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['Activas', 'Completadas', 'Todas'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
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
            onClick={() => {
              setProdId(state.products.find((p) => p.estado === 'Activo')?.id || '');
              setQty('1000');
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva Orden de Reposición</span>
          </button>
        )}
      </div>

      {/* Production Orders List */}
      <div className="grid grid-cols-1 gap-4">
        {filteredOps.map((op) => {
          const progressPct = Math.min(
            100,
            Math.round((op.unidadesAprobadas / Math.max(1, op.cantidadSolicitada)) * 100)
          );
          const nextStage = NEXT_STAGE_MAP[op.estado];
          const isActive = op.estado !== 'Completada' && op.estado !== 'Cancelada';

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
                      Operario: <strong className="text-slate-900">{op.operarioAsignado}</strong>
                    </span>
                    <span>
                      Plazo estimado: <strong>{formatDate(op.fechaLimiteEstimada)}</strong>
                    </span>
                    <span>Pellets est.: {op.pelletsEstimadosKg} kg</span>
                    {op.operariosAdicionalesSolicitados && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Apoyo de operario adicional solicitado</span>
                      </span>
                    )}
                  </div>
                  {op.observaciones && (
                    <p className="text-xs text-slate-500">{op.observaciones}</p>
                  )}
                </div>

                {/* Right Metrics + Actions */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:shrink-0">
                  <div className="min-w-[190px] space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-600">
                        <strong className="font-mono text-slate-900">
                          {formatNumber(op.unidadesAprobadas)}
                        </strong>{' '}
                        / {formatNumber(op.cantidadSolicitada)} uds
                      </span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {progressPct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Mermas reportadas: {formatNumber(op.unidadesDefectuosas)} uds
                    </div>
                  </div>

                  {isActive && (
                    <div className="flex flex-wrap items-center gap-2">
                      {nextStage && (
                        <button
                          type="button"
                          onClick={() => advanceProductionOrder(op.id, nextStage)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Pasar a {nextStage}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openReportModal(op)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Reportar Unidades</span>
                      </button>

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
                    </div>
                  )}
                </div>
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
              {state.products
                .filter((p) => p.estado === 'Activo')
                .map((p) => (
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

      {/* Report Units & Quality Modal */}
      <Modal
        open={Boolean(reportOp)}
        onClose={() => setReportOp(null)}
        title={reportOp ? `Reportar Avance y Calidad — ${reportOp.codigo}` : ''}
        subtitle={
          reportOp
            ? `${reportOp.productoNombre} · Meta: ${formatNumber(reportOp.cantidadSolicitada)} uds (Llevan ${formatNumber(reportOp.unidadesAprobadas)} aprobadas)`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleReportSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Unidades aprobadas (ingresan a stock físico) *
            </label>
            <input
              type="number"
              min={0}
              required
              value={approvedInput}
              onChange={(e) => setApprovedInput(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Unidades defectuosas / merma (se separan para reciclaje)
            </label>
            <input
              type="number"
              min={0}
              required
              value={defectiveInput}
              onChange={(e) => setDefectiveInput(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={markComplete}
              onChange={(e) => setMarkComplete(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>Marcar esta orden de producción como Completada</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setReportOp(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Guardar Reporte
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
