import React from 'react';
import { OrderStatus, ProductionStatus, DeliveryStatus } from '../types/nitoplast';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PackageCheck,
  Truck,
  XCircle,
  Factory,
  Wallet,
} from 'lucide-react';

export const OrderStatusBadge: React.FC<{ status: OrderStatus }> = ({ status }) => {
  const styles: Record<OrderStatus, { text: string; icon: React.ReactNode }> = {
    Confirmado: {
      text: 'text-sky-700',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
    },
    'En Producción': {
      text: 'text-amber-700',
      icon: <Factory className="h-3.5 w-3.5 shrink-0" />,
    },
    'Listo para Entrega': {
      text: 'text-emerald-700',
      icon: <PackageCheck className="h-3.5 w-3.5 shrink-0" />,
    },
    'En Despacho': {
      text: 'text-blue-700',
      icon: <Truck className="h-3.5 w-3.5 shrink-0" />,
    },
    Entregado: {
      text: 'text-emerald-700',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
    },
    'Pago Pendiente': {
      text: 'text-amber-700',
      icon: <Wallet className="h-3.5 w-3.5 shrink-0" />,
    },
    Finalizado: {
      text: 'text-slate-800',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />,
    },
    Cancelado: {
      text: 'text-red-700',
      icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
    },
  };

  const cfg = styles[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.text}`}>
      {cfg.icon}
      <span>{status}</span>
    </span>
  );
};

export const ProductionStatusBadge: React.FC<{ status: ProductionStatus }> = ({ status }) => {
  const styles: Record<ProductionStatus, { text: string; icon: React.ReactNode }> = {
    Pendiente: {
      text: 'text-slate-600',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
    },
    'En Extrusión': {
      text: 'text-blue-700',
      icon: <Factory className="h-3.5 w-3.5 shrink-0" />,
    },
    'En Corte y Sellado': {
      text: 'text-amber-700',
      icon: <Factory className="h-3.5 w-3.5 shrink-0" />,
    },
    'Control de Calidad': {
      text: 'text-indigo-700',
      icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" />,
    },
    Completada: {
      text: 'text-emerald-700',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
    },
    Cancelada: {
      text: 'text-red-700',
      icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
    },
  };
  const cfg = styles[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.text}`}>
      {cfg.icon}
      <span>{status}</span>
    </span>
  );
};

export const DeliveryStatusBadge: React.FC<{ status: DeliveryStatus }> = ({ status }) => {
  const styles: Record<DeliveryStatus, { text: string; icon: React.ReactNode }> = {
    'En espera de recogida': {
      text: 'text-amber-700',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
    },
    'Pendiente de despacho': {
      text: 'text-sky-700',
      icon: <PackageCheck className="h-3.5 w-3.5 shrink-0" />,
    },
    'En proceso de envío': {
      text: 'text-blue-700',
      icon: <Truck className="h-3.5 w-3.5 shrink-0" />,
    },
    Entregado: {
      text: 'text-emerald-700',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
    },
    Cancelado: {
      text: 'text-red-700',
      icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
    },
  };
  const cfg = styles[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.text}`}>
      {cfg.icon}
      <span>{status}</span>
    </span>
  );
};
