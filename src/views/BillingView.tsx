import React, { useState } from 'react';
import { AlertCircle, CreditCard, FileDown, FileText, Wallet } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';
import { Modal } from '../components/Modal';
import { OrderStatusBadge } from '../components/StatusIndicator';
import { Order, PaymentMethod } from '../types/nitoplast';
import { formatCOP, formatDateTime } from '../utils/format';
import { downloadInvoicePdf } from '../utils/invoicePdf';

type BillingTab = 'cartera' | 'pagos';

export const BillingView: React.FC = () => {
  const { state, registerPayment, generateInvoice, notify } = useNitoplast();
  const [tab, setTab] = useState<BillingTab>('cartera');

  // Register Payment Modal
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Transferencia Bancolombia');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const activeBillableOrders = state.orders.filter((o) => o.estado !== 'Cancelado');
  const totalBilled = activeBillableOrders.reduce((sum, o) => sum + o.total, 0);
  const totalCollected = activeBillableOrders.reduce((sum, o) => sum + o.totalPagado, 0);
  const totalPending = Math.max(0, totalBilled - totalCollected);

  const openPaymentModal = (order: Order) => {
    const saldo = Math.max(0, order.total - order.totalPagado);
    setPayOrder(order);
    setPayAmount(String(saldo));
    setPayMethod('Transferencia Bancolombia');
    setPayRef('');
    setPayNotes('');
    setPayError(null);
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder) return;
    setPayError(null);

    const res = registerPayment({
      pedidoId: payOrder.id,
      monto: Number(payAmount),
      metodoPago: payMethod,
      referencia: payRef,
      observaciones: payNotes,
    });

    if (!res.ok) {
      setPayError(res.error || 'No se pudo registrar el pago.');
      return;
    }
    setPayOrder(null);
  };

  const handleDownloadInvoicePdf = async (orderId: string) => {
    const res = generateInvoice(orderId);
    if (!res.ok || !res.data) {
      notify('error', res.error || 'No se pudo generar la factura PDF.');
      return;
    }
    await downloadInvoicePdf(res.data, state.config);
  };

  return (
    <div className="space-y-6">
      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Ventas Activas</span>
            <CreditCard className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {formatCOP(totalBilled)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Recaudo Confirmado</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {formatCOP(totalCollected)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Cartera / Saldo por Cobrar</span>
            <FileText className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {formatCOP(totalPending)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1 w-fit">
        {[
          { id: 'cartera', label: 'Cartera por Pedido' },
          { id: 'pagos', label: `Historial de Pagos y Abonos (${state.payments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as BillingTab)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Cartera por Pedido */}
      {tab === 'cartera' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Pedido</th>
                  <th className="px-5 py-3">Cliente</th>
                  <th className="px-5 py-3">Condición</th>
                  <th className="px-5 py-3">Estado Pedido</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Pagado</th>
                  <th className="px-5 py-3 text-right">Saldo</th>
                  <th className="px-5 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeBillableOrders.map((order) => {
                  const saldo = Math.max(0, order.total - order.totalPagado);
                  const existingInvoice = state.invoices.find((i) => i.pedidoId === order.id);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {order.codigo}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">
                        {order.clienteNombre}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {order.condicionPago}
                      </td>
                      <td className="px-5 py-3.5">
                        <OrderStatusBadge status={order.estado} />
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCOP(order.total)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatCOP(order.totalPagado)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                        <span className={saldo > 0 ? 'text-amber-700' : 'text-slate-400'}>
                          {formatCOP(saldo)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {saldo > 0 && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(order)}
                              className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              Registrar Abono / Pago
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDownloadInvoicePdf(order.id)}
                            title={
                              existingInvoice
                                ? `Descargar PDF ${existingInvoice.numeroFactura}`
                                : 'Generar y descargar factura PDF'
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <FileDown className="h-3.5 w-3.5 text-emerald-700" />
                            <span>
                              {existingInvoice ? `${existingInvoice.numeroFactura} PDF` : 'Facturar PDF'}
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {activeBillableOrders.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                      No hay pedidos facturables registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Payments History */}
      {tab === 'pagos' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Comprobante</th>
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-5 py-3">Pedido</th>
                  <th className="px-5 py-3">Cliente</th>
                  <th className="px-5 py-3">Método y Referencia</th>
                  <th className="px-5 py-3 text-right">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {p.codigo}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(p.fecha)}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {p.pedidoCodigo}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{p.clienteNombre}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {p.metodoPago} · <span className="font-mono">{p.referencia}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatCOP(p.monto)}
                    </td>
                  </tr>
                ))}
                {state.payments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                      No se han registrado pagos ni abonos aún.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      <Modal
        open={Boolean(payOrder)}
        onClose={() => setPayOrder(null)}
        title={payOrder ? `Registrar Pago / Abono — ${payOrder.codigo}` : ''}
        subtitle={
          payOrder
            ? `${payOrder.clienteNombre} · Saldo pendiente: ${formatCOP(Math.max(0, payOrder.total - payOrder.totalPagado))}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {payOrder && (
          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            {payError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{payError}</span>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Monto a abonar (COP) *
              </label>
              <input
                type="number"
                min={1}
                max={Math.max(1, payOrder.total - payOrder.totalPagado)}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Método de pago *
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="Transferencia Bancolombia">Transferencia Bancolombia</option>
                <option value="Nequi">Nequi</option>
                <option value="Efectivo">Efectivo</option>
                <option value="Consignación">Consignación</option>
                <option value="Datafono">Datafono</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Referencia / Comprobante
              </label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Ej. TRF-99104 o Caja"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Observaciones</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Nota adicional..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setPayOrder(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Confirmar Pago
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
