import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { formatNumber } from '../utils/format';

export const InventoryView: React.FC = () => {
  const { state } = useNitoplast();
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const filteredProducts = state.products.filter(
    (p) =>
      !q ||
      p.codigo.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      p.color.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-5">
      {/* Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs font-medium text-slate-500">
          Productos Terminados ({filteredProducts.length})
        </p>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar producto..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Finished Goods Table */}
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
                  </tr>
                );
              })}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    No hay productos registrados en el inventario.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
