import React, { useState } from 'react';
import { AlertCircle, Edit2, Plus, Power, Search } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { Modal } from '../components/Modal';
import { Product, ProductCategory, ProductStatus } from '../types/nitoplast';
import { formatCOP, formatNumber } from '../utils/format';

export const ProductsView: React.FC = () => {
  const { state, addProduct, updateProduct, toggleProductStatus } = useNitoplast();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todos' | ProductCategory>('Todos');
  const [statusFilter, setStatusFilter] = useState<'Todos' | ProductStatus>('Todos');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [codigo, setCodigo] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory>('Bolsa Plástica');
  const [nombre, setNombre] = useState('');
  const [tamano, setTamano] = useState('');
  const [calibreMaterial, setCalibreMaterial] = useState('');
  const [color, setColor] = useState('');
  const [unidadesPorPaquete, setUnidadesPorPaquete] = useState('100');
  const [precioUnitario, setPrecioUnitario] = useState('');
  const [capacidadDiaria, setCapacidadDiaria] = useState('1500');
  const [stockFisico, setStockFisico] = useState('0');
  const [stockMinimo, setStockMinimo] = useState('500');
  const [estado, setEstado] = useState<ProductStatus>('Activo');

  const openCreateModal = () => {
    setEditingProduct(null);
    setCodigo('');
    setCategoria('Bolsa Plástica');
    setNombre('');
    setTamano('');
    setCalibreMaterial('Calibre 2.0 · Polietileno Reciclado');
    setColor('Negro');
    setUnidadesPorPaquete('100');
    setPrecioUnitario('');
    setCapacidadDiaria('1500');
    setStockFisico('0');
    setStockMinimo('500');
    setEstado('Activo');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setCodigo(p.codigo);
    setCategoria(p.categoria);
    setNombre(p.nombre);
    setTamano(p.tamano);
    setCalibreMaterial(p.calibreMaterial);
    setColor(p.color);
    setUnidadesPorPaquete(String(p.unidadesPorPaquete));
    setPrecioUnitario(String(p.precioUnitario));
    setCapacidadDiaria(String(p.capacidadDiaria));
    setStockFisico(String(p.stockFisico));
    setStockMinimo(String(p.stockMinimo));
    setEstado(p.estado);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedPrice = Number(precioUnitario);
    const parsedCap = Number(capacidadDiaria);
    const parsedPack = Number(unidadesPorPaquete);
    const parsedStock = Number(stockFisico);
    const parsedMin = Number(stockMinimo);

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFormError('El precio unitario debe ser un valor numérico mayor a 0.');
      return;
    }
    if (!Number.isFinite(parsedCap) || parsedCap <= 0) {
      setFormError('La capacidad de producción diaria debe ser mayor a 0.');
      return;
    }

    const res = editingProduct
      ? updateProduct(editingProduct.id, {
          codigo,
          categoria,
          nombre,
          tamano,
          calibreMaterial,
          color,
          unidadesPorPaquete: parsedPack,
          precioUnitario: parsedPrice,
          capacidadDiaria: parsedCap,
          stockMinimo: parsedMin,
          estado,
        })
      : addProduct({
          codigo,
          categoria,
          nombre,
          tamano,
          calibreMaterial,
          color,
          unidadesPorPaquete: parsedPack,
          precioUnitario: parsedPrice,
          capacidadDiaria: parsedCap,
          stockFisico: parsedStock,
          stockMinimo: parsedMin,
          estado,
        });

    if (!res.ok) {
      setFormError(res.error || 'Error al guardar el producto.');
      return;
    }
    setModalOpen(false);
  };

  const filteredProducts = state.products.filter((p) => {
    const matchCat = categoryFilter === 'Todos' || p.categoria === categoryFilter;
    const matchStatus = statusFilter === 'Todos' || p.estado === statusFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      p.codigo.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      p.color.toLowerCase().includes(q) ||
      p.tamano.toLowerCase().includes(q);
    return matchCat && matchStatus && matchQuery;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, referencia, color o talla..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['Todos', 'Bolsa Plástica', 'Rollo Plástico'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['Todos', 'Activo', 'Inactivo'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Nuevo Producto</span>
        </button>
      </div>

      {/* Product Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Código</th>
                <th className="px-5 py-3">Producto y Especificaciones</th>
                <th className="px-5 py-3">Color</th>
                <th className="px-5 py-3 text-right">Precio Unit.</th>
                <th className="px-5 py-3 text-right">Capacidad / Día</th>
                <th className="px-5 py-3 text-right">Stock Libre</th>
                <th className="px-5 py-3">Estado</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.map((p) => {
                const stockLibre = Math.max(0, p.stockFisico - p.stockReservado);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {p.codigo}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">{p.nombre}</div>
                      <div className="text-xs text-slate-500">
                        {p.categoria} · {p.tamano} · {p.calibreMaterial} · {p.unidadesPorPaquete} uds/paq
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap">{p.color}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCOP(p.precioUnitario)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {formatNumber(p.capacidadDiaria)} uds
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatNumber(stockLibre)} uds
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-xs font-semibold ${
                          p.estado === 'Activo' ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {p.estado}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Editar producto"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleProductStatus(p.id)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title={p.estado === 'Activo' ? 'Desactivar producto' : 'Activar producto'}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No hay productos que coincidan con el filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProduct ? `Editar ${editingProduct.codigo}` : 'Registrar Producto en Catálogo'}
        subtitle="Defina especificaciones técnicas, precio unitario (> $0) y capacidad diaria para cálculo de plazos."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Código único *</label>
              <input
                type="text"
                required
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Ej. BOL-IND-80X110-N"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Categoría *</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as ProductCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              >
                <option value="Bolsa Plástica">Bolsa Plástica</option>
                <option value="Rollo Plástico">Rollo Plástico</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Estado *</label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value as ProductStatus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              >
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nombre / Referencia *
              </label>
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Bolsa Industrial Reforzada 80x110"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tamaño / Talla *
              </label>
              <input
                type="text"
                required
                value={tamano}
                onChange={(e) => setTamano(e.target.value)}
                placeholder="Ej. 80x110 cm o 50 cm x 300 m"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Calibre / Material *
              </label>
              <input
                type="text"
                required
                value={calibreMaterial}
                onChange={(e) => setCalibreMaterial(e.target.value)}
                placeholder="Ej. Calibre 2.5 · Polietileno Reciclado"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Color *</label>
              <input
                type="text"
                required
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Ej. Negro, Verde, Rojo, Transparente"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Precio Unit. (COP) *
              </label>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={precioUnitario}
                onChange={(e) => setPrecioUnitario(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Capacidad / Día *
              </label>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={capacidadDiaria}
                onChange={(e) => setCapacidadDiaria(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Uds / Paquete
              </label>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={unidadesPorPaquete}
                onChange={(e) => setUnidadesPorPaquete(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Stock Mínimo
              </label>
              <input
                type="number"
                required
                min={0}
                step={1}
                value={stockMinimo}
                onChange={(e) => setStockMinimo(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {!editingProduct && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Existencia física inicial (unidades)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={stockFisico}
                onChange={(e) => setStockFisico(e.target.value)}
                className="w-48 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {editingProduct ? 'Guardar Cambios' : 'Crear Producto'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
