import React, { useState } from 'react';
import { AlertTriangle, ArrowDownUp, Edit3, Factory, Recycle, Search } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { Modal } from '../components/Modal';
import { Product, RawMaterial } from '../types/nitoplast';
import { formatDateTime, formatNumber } from '../utils/format';

type InventoryTab = 'productos' | 'materias' | 'mermas' | 'kardex';

export const InventoryView: React.FC = () => {
  const {
    state,
    activeRole,
    adjustProductStock,
    adjustRawMaterialStock,
    registerDefectiveReturn,
    createProductionOrder,
    setActiveView,
    notify,
  } = useNitoplast();

  const [tab, setTab] = useState<InventoryTab>('productos');
  const [search, setSearch] = useState('');

  // Adjust finished good modal
  const [adjustProd, setAdjustProd] = useState<Product | null>(null);
  const [deltaQty, setDeltaQty] = useState('0');
  const [adjustNote, setAdjustNote] = useState('');

  // Adjust raw material modal
  const [adjustMat, setAdjustMat] = useState<RawMaterial | null>(null);
  const [newMatStock, setNewMatStock] = useState('0');
  const [matNote, setMatNote] = useState('');

  // Defective return modal
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnSupplier, setReturnSupplier] = useState('Recuperadora Plásticos del Norte S.A.S.');
  const [returnWeight, setReturnWeight] = useState('12');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});

  const openReturnModal = () => {
    const initial: Record<string, number> = {};
    state.products.forEach((p) => {
      if (p.stockDefectuoso > 0) initial[p.id] = p.stockDefectuoso;
    });
    setReturnQuantities(initial);
    setReturnOpen(true);
  };

  const handleAdjustProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProd) return;
    const res = adjustProductStock(adjustProd.id, Number(deltaQty), adjustNote);
    if (res.ok) {
      setAdjustProd(null);
      setDeltaQty('0');
      setAdjustNote('');
    } else if (res.error) {
      notify('error', res.error);
    }
  };

  const handleAdjustMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustMat) return;
    const res = adjustRawMaterialStock(adjustMat.id, Number(newMatStock), matNote);
    if (res.ok) {
      setAdjustMat(null);
    }
  };

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const items = Object.entries(returnQuantities)
      .filter(([, q]) => q > 0)
      .map(([productoId, cantidad]) => ({ productoId, cantidad }));
    const res = registerDefectiveReturn({
      proveedor: returnSupplier,
      pesoKgEstimado: Number(returnWeight),
      items,
      observaciones: returnNotes,
    });
    if (res.ok) {
      setReturnOpen(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredProducts = state.products.filter(
    (p) =>
      !q ||
      p.codigo.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      p.color.toLowerCase().includes(q)
  );

  const productsWithDefects = state.products.filter((p) => p.stockDefectuoso > 0);
  const totalDefectives = productsWithDefects.reduce((sum, p) => sum + p.stockDefectuoso, 0);

  return (
    <div className="space-y-5">
      {/* Segmented Tabs + Search */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1">
          {[
            { id: 'productos', label: 'Productos Terminados' },
            { id: 'materias', label: 'Materias Primas (Pellets y Tintes)' },
            { id: 'mermas', label: `Mermas y Defectuosas (${formatNumber(totalDefectives)})` },
            { id: 'kardex', label: 'Kardex de Movimientos' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as InventoryTab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {tab === 'productos' && (
            <div className="relative w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar producto..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          {tab === 'mermas' && totalDefectives > 0 && (
            <button
              type="button"
              onClick={openReturnModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Recycle className="h-4 w-4" />
              <span>Entregar Defectuosas a Proveedor</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Finished Goods */}
      {tab === 'productos' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Producto</th>
                  <th className="px-5 py-3 text-right">Stock Físico</th>
                  <th className="px-5 py-3 text-right">Reservado</th>
                  <th className="px-5 py-3 text-right">Stock Libre Real</th>
                  <th className="px-5 py-3 text-right">Paquetes Libres</th>
                  <th className="px-5 py-3 text-right">Defectuosas</th>
                  <th className="px-5 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const libre = Math.max(0, p.stockFisico - p.stockReservado);
                  const packs = Math.floor(libre / Math.max(1, p.unidadesPorPaquete));
                  const isLow = libre <= p.stockMinimo;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {p.codigo}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-medium text-slate-900">{p.nombre}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {p.tamano} · {p.color} · Mínimo: {formatNumber(p.stockMinimo)} uds
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                        {formatNumber(p.stockFisico)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-sky-700 tabular-nums">
                        {formatNumber(p.stockReservado)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-bold tabular-nums">
                        <span className={isLow ? 'text-red-700' : 'text-emerald-700'}>
                          {formatNumber(libre)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatNumber(packs)} {p.categoria === 'Rollo Plástico' ? 'rollos' : 'paq.'}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-amber-700 tabular-nums">
                        {formatNumber(p.stockDefectuoso)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustProd(p);
                              setDeltaQty('0');
                              setAdjustNote('');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <ArrowDownUp className="h-3.5 w-3.5" />
                            <span>Ajustar</span>
                          </button>
                          {activeRole === 'Propietaria' && isLow && (
                            <button
                              type="button"
                              onClick={() => {
                                createProductionOrder({
                                  productoId: p.id,
                                  cantidadSolicitada: Math.max(500, p.stockMinimo * 2 - libre),
                                  operarioAsignado: 'Carlos Mendoza',
                                  prioridad: 'Alta',
                                  observaciones: `Reposición preventiva por stock libre bajo (${libre} uds).`,
                                });
                                setActiveView('production');
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <Factory className="h-3.5 w-3.5" />
                              <span>Reponer</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Raw Materials */}
      {tab === 'materias' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Código</th>
                  <th className="px-5 py-3">Materia Prima</th>
                  <th className="px-5 py-3">Tipo</th>
                  <th className="px-5 py-3">Proveedor</th>
                  <th className="px-5 py-3 text-right">Stock Actual</th>
                  <th className="px-5 py-3 text-right">Stock Mínimo</th>
                  <th className="px-5 py-3 text-right">Actualizar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.rawMaterials.map((mat) => {
                  const isLow = mat.stockActual <= mat.stockMinimo;
                  return (
                    <tr key={mat.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {mat.codigo}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{mat.nombre}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">{mat.tipo}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">{mat.proveedor}</td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                        <span className={isLow ? 'text-red-700' : 'text-slate-900'}>
                          {formatNumber(mat.stockActual)} {mat.unidad}
                        </span>
                        {isLow && (
                          <AlertTriangle className="ml-1.5 inline h-3.5 w-3.5 text-amber-600" />
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatNumber(mat.stockMinimo)} {mat.unidad}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustMat(mat);
                            setNewMatStock(String(mat.stockActual));
                            setMatNote('');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Registrar ingreso / conteo</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Mermas & Defective Returns */}
      {tab === 'mermas' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Material Defectuoso Acumulado en Planta
              </h2>
              <p className="text-xs text-slate-500">
                Unidades rechazadas en control de calidad apiladas para entrega a reciclaje
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {productsWithDefects.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <div className="font-medium text-slate-900">{p.nombre}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {p.codigo} · {p.color}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-amber-700 tabular-nums">
                    {formatNumber(p.stockDefectuoso)} uds
                  </div>
                </div>
              ))}
              {productsWithDefects.length === 0 && (
                <div className="px-5 py-8 text-center text-sm text-slate-500">
                  No hay unidades defectuosas pendientes por entregar al proveedor.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Historial de Entregas al Proveedor (Reciclaje)
              </h2>
              <p className="text-xs text-slate-500">
                Trazabilidad de devolución de material para reproceso en pellets
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {state.defectiveReturns.map((ret) => (
                <div key={ret.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-900">{ret.codigo}</span>
                    <span className="text-slate-500">{formatDateTime(ret.fecha)}</span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900">{ret.proveedor}</div>
                  <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    Total: <strong>{formatNumber(ret.totalUnidades)} uds</strong> (~{ret.pesoKgEstimado} kg)
                  </div>
                  {ret.observaciones && (
                    <div className="mt-1 text-xs text-slate-500">{ret.observaciones}</div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Tab 4: Kardex */}
      {tab === 'kardex' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Fecha y Hora</th>
                  <th className="px-5 py-3">Tipo</th>
                  <th className="px-5 py-3">Producto</th>
                  <th className="px-5 py-3">Referencia</th>
                  <th className="px-5 py-3">Rol</th>
                  <th className="px-5 py-3 text-right">Cantidad</th>
                  <th className="px-5 py-3">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.movements.map((mov) => (
                  <tr key={mov.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(mov.fecha)}
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {mov.tipo}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-slate-900">
                      {mov.productoNombre}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {mov.referencia}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{mov.actorRol}</td>
                    <td
                      className={`px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        mov.cantidad >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {mov.cantidad > 0 ? `+${formatNumber(mov.cantidad)}` : formatNumber(mov.cantidad)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{mov.nota || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Adjust Product Stock Modal */}
      <Modal
        open={Boolean(adjustProd)}
        onClose={() => setAdjustProd(null)}
        title={adjustProd ? `Ajustar Existencia: ${adjustProd.codigo}` : ''}
        subtitle={
          adjustProd
            ? `Stock físico actual: ${formatNumber(adjustProd.stockFisico)} · Reservado: ${formatNumber(adjustProd.stockReservado)}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAdjustProduct} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Variación (+ ingreso / - salida) *
            </label>
            <input
              type="number"
              required
              value={deltaQty}
              onChange={(e) => setDeltaQty(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Motivo / Nota *</label>
            <input
              type="text"
              required
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="Ej. Conteo físico de bodega"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustProd(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Aplicar Ajuste
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Raw Material Modal */}
      <Modal
        open={Boolean(adjustMat)}
        onClose={() => setAdjustMat(null)}
        title={adjustMat ? `Actualizar ${adjustMat.nombre}` : ''}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAdjustMaterial} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nueva existencia total ({adjustMat?.unidad}) *
            </label>
            <input
              type="number"
              min={0}
              step="0.5"
              required
              value={newMatStock}
              onChange={(e) => setNewMatStock(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Observación</label>
            <input
              type="text"
              value={matNote}
              onChange={(e) => setMatNote(e.target.value)}
              placeholder="Ej. Ingreso compra proveedor factura #402"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustMat(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>

      {/* Defective Return Modal */}
      <Modal
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title="Registrar Entrega de Defectuosas al Proveedor"
        subtitle="Descuenta el material defectuoso acumulado en planta y genera registro para reciclaje."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleReturnSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Proveedor receptor *
              </label>
              <input
                type="text"
                required
                value={returnSupplier}
                onChange={(e) => setReturnSupplier(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Peso estimado (kg) *
              </label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                required
                value={returnWeight}
                onChange={(e) => setReturnWeight(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-700">
              Unidades defectuosas por referencia
            </div>
            {productsWithDefects.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate text-slate-800">
                  {p.codigo} — {p.nombre} (disp: {formatNumber(p.stockDefectuoso)})
                </span>
                <input
                  type="number"
                  min={0}
                  max={p.stockDefectuoso}
                  value={returnQuantities[p.id] ?? 0}
                  onChange={(e) =>
                    setReturnQuantities((prev) => ({
                      ...prev,
                      [p.id]: Math.min(p.stockDefectuoso, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-24 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-right font-mono"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Observaciones</label>
            <input
              type="text"
              value={returnNotes}
              onChange={(e) => setReturnNotes(e.target.value)}
              placeholder="Ej. Entrega en bultos sellados para reproceso."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReturnOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Confirmar Entrega al Proveedor
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
