import React, { useState } from 'react';
import { AlertCircle, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { Modal } from '../components/Modal';
import { Client, ClientType } from '../types/nitoplast';
import { formatDate } from '../utils/format';

const CLIENT_TYPES: ClientType[] = ['Comerciante', 'Entidad', 'Persona Natural'];

export const ClientsView: React.FC = () => {
  const { state, addClient, updateClient, deleteClient, notify } = useNitoplast();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'Todos' | ClientType>('Todos');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [nombre, setNombre] = useState('');
  const [documentoNit, setDocumentoNit] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');
  const [tipoCliente, setTipoCliente] = useState<ClientType>('Comerciante');
  const [observaciones, setObservaciones] = useState('');

  const openCreateModal = () => {
    setEditingClient(null);
    setNombre('');
    setDocumentoNit('');
    setTelefono('');
    setDireccion('');
    setTipoCliente('Comerciante');
    setObservaciones('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (client: Client) => {
    setEditingClient(client);
    setNombre(client.nombre);
    setDocumentoNit(client.documentoNit);
    setTelefono(client.telefono);
    setDireccion(client.direccion);
    setTipoCliente(client.tipoCliente);
    setObservaciones(client.observaciones || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const payload = {
      nombre,
      documentoNit,
      telefono,
      direccion,
      tipoCliente,
      observaciones,
    };

    const res = editingClient
      ? updateClient(editingClient.id, payload)
      : addClient(payload);

    if (!res.ok) {
      setFormError(res.error || 'No se pudo guardar el cliente.');
      return;
    }
    setModalOpen(false);
  };

  const filteredClients = state.clients.filter((c) => {
    const matchesType = typeFilter === 'Todos' || c.tipoCliente === typeFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.nombre.toLowerCase().includes(q) ||
      c.documentoNit.toLowerCase().includes(q) ||
      c.telefono.toLowerCase().includes(q) ||
      c.direccion.toLowerCase().includes(q);
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, NIT, teléfono o dirección..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['Todos', ...CLIENT_TYPES] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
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
          <span>Registrar Cliente</span>
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Nombre / Razón Social</th>
                <th className="px-5 py-3">Documento / NIT</th>
                <th className="px-5 py-3">Tipo</th>
                <th className="px-5 py-3">Teléfono</th>
                <th className="px-5 py-3">Dirección Predeterminada</th>
                <th className="px-5 py-3 text-right">Pedidos</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClients.map((client) => {
                const orderCount = state.orders.filter(
                  (o) => o.clienteId === client.id && o.estado !== 'Cancelado'
                ).length;
                return (
                  <tr key={client.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">{client.nombre}</div>
                      <div className="text-xs text-slate-500">
                        Actualizado {formatDate(client.updatedAt)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {client.documentoNit}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                      {client.tipoCliente}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {client.telefono}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{client.direccion}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {orderCount}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(client)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Editar cliente"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = deleteClient(client.id);
                            if (!res.ok && res.error) {
                              notify('error', res.error);
                            }
                          }}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          title="Eliminar cliente"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredClients.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                    No se encontraron clientes con los criterios aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingClient ? 'Editar Cliente' : 'Registrar Nuevo Cliente'}
        subtitle={
          editingClient
            ? 'Los cambios de teléfono o dirección predeterminada aplicarán a los pedidos nuevos.'
            : 'Se validará automáticamente que no existan duplicados por nombre, documento o teléfono.'
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nombre completo / Razón social *
            </label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Distribuidora El Poblado S.A.S."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Documento / NIT *
              </label>
              <input
                type="text"
                required
                value={documentoNit}
                onChange={(e) => setDocumentoNit(e.target.value)}
                placeholder="Ej. 900.512.340-1"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tipo de cliente *
              </label>
              <select
                value={tipoCliente}
                onChange={(e) => setTipoCliente(e.target.value as ClientType)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              >
                {CLIENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Teléfono *</label>
              <input
                type="text"
                required
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej. 3154829011"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Dirección predeterminada *
              </label>
              <input
                type="text"
                required
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                placeholder="Ej. Cra 52 # 45-10, Medellín"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Observaciones comerciales
            </label>
            <textarea
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Notas sobre horarios de entrega o requerimientos especiales..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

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
              {editingClient ? 'Guardar Cambios' : 'Registrar Cliente'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
