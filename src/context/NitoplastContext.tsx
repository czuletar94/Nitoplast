import React, { createContext, useContext, useEffect, useState } from 'react';
import { createSeedData, OPERATORS_LIST } from '../data/seedData';
import {
  Client,
  DefectiveReturnBatch,
  Delivery,
  GlobalConfig,
  InventoryMovement,
  Invoice,
  NitoplastState,
  Order,
  OrderChannel,
  OrderItem,
  Payment,
  PaymentCondition,
  PaymentMethod,
  Product,
  ProductionOrder,
  ProductionStatus,
  RawMaterial,
  UserRole,
  ViewId,
} from '../types/nitoplast';
import {
  addDaysIso,
  computeEstimatedDays,
  generateId,
  normalizeDigits,
  normalizeText,
} from '../utils/format';

const STORAGE_KEY = 'nitoplast_erp_state_v1';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

interface CreateOrderInput {
  clienteId: string;
  fechaSolicitud: string;
  canal: OrderChannel;
  condicionPago: PaymentCondition;
  telefonoEntrega: string;
  direccionEntrega: string;
  observaciones?: string;
  items: { productoId: string; cantidad: number }[];
  generarProduccionFaltante: boolean;
  pagoInicial?: {
    monto: number;
    metodoPago: PaymentMethod;
    referencia: string;
  };
}

interface NitoplastContextValue {
  state: NitoplastState;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  activeView: ViewId;
  setActiveView: (view: ViewId) => void;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;

  // Clients
  addClient: (data: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => ActionResult<Client>;
  updateClient: (id: string, data: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => ActionResult<Client>;
  deleteClient: (id: string) => ActionResult;

  // Products
  addProduct: (
    data: Omit<Product, 'id' | 'stockReservado' | 'stockDefectuoso'>
  ) => ActionResult<Product>;
  updateProduct: (
    id: string,
    data: Partial<Omit<Product, 'id' | 'stockReservado' | 'stockDefectuoso'>>
  ) => ActionResult<Product>;
  toggleProductStatus: (id: string) => void;

  // Orders
  createOrder: (input: CreateOrderInput) => ActionResult<Order>;
  cancelOrder: (orderId: string) => ActionResult;
  generateProductionForOrder: (orderId: string) => ActionResult<ProductionOrder[]>;

  // Production
  createProductionOrder: (input: {
    productoId: string;
    cantidadSolicitada: number;
    operarioAsignado: string;
    prioridad: 'Alta' | 'Normal';
    pedidoId?: string;
    observaciones?: string;
  }) => ActionResult<ProductionOrder>;
  advanceProductionOrder: (opId: string, nextStatus: ProductionStatus) => ActionResult;
  reportProductionUnits: (
    opId: string,
    approvedDelta: number,
    defectiveDelta: number,
    markComplete: boolean
  ) => ActionResult;
  toggleAdditionalOperators: (opId: string) => void;

  // Inventory & Mermas
  adjustProductStock: (productId: string, deltaFisico: number, nota: string) => ActionResult;
  adjustRawMaterialStock: (materialId: string, newStock: number, nota: string) => ActionResult;
  registerDefectiveReturn: (input: {
    proveedor: string;
    pesoKgEstimado: number;
    items: { productoId: string; cantidad: number }[];
    observaciones?: string;
  }) => ActionResult<DefectiveReturnBatch>;

  // Deliveries
  dispatchDelivery: (
    deliveryId: string,
    conductor: string,
    vehiculo: string,
    fechaProgramada: string
  ) => ActionResult;
  confirmDelivery: (
    deliveryId: string,
    fechaHoraEntrega: string,
    receptorNombre: string,
    observaciones?: string
  ) => ActionResult;

  // Payments & Invoices
  registerPayment: (input: {
    pedidoId: string;
    monto: number;
    metodoPago: PaymentMethod;
    referencia: string;
    observaciones?: string;
  }) => ActionResult<Payment>;
  generateInvoice: (pedidoId: string) => ActionResult<Invoice>;

  // Config & Backup
  updateConfig: (config: Partial<GlobalConfig>) => ActionResult;
  restoreSeedData: () => void;
  exportJson: () => string;
  importJson: (jsonText: string) => ActionResult;
}

const NitoplastContext = createContext<NitoplastContextValue | null>(null);

const ROLE_ALLOWED_VIEWS: Record<UserRole, ViewId[]> = {
  Propietaria: [
    'dashboard',
    'orders',
    'clients',
    'products',
    'inventory',
    'production',
    'deliveries',
    'billing',
    'settings',
  ],
  Operario: ['production', 'inventory'],
  Repartidor: ['deliveries'],
};

export function getAllowedViewsForRole(role: UserRole): ViewId[] {
  return ROLE_ALLOWED_VIEWS[role];
}

function loadInitialState(): NitoplastState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NitoplastState;
      if (parsed && Array.isArray(parsed.clients) && Array.isArray(parsed.products) && parsed.config) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data if storage is corrupted
  }
  return createSeedData();
}

function nextSequentialCode(prefix: string, existingCodes: string[], startNumber: number): string {
  let maxNum = startNumber - 1;
  for (const code of existingCodes) {
    const match = code.match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }
  return `${prefix}-${maxNum + 1}`;
}

export const NitoplastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<NitoplastState>(loadInitialState);
  const [activeRole, setActiveRoleState] = useState<UserRole>('Propietaria');
  const [activeView, setActiveViewState] = useState<ViewId>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const notify = (type: ToastMessage['type'], text: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const setActiveRole = (role: UserRole) => {
    setActiveRoleState(role);
    const allowed = ROLE_ALLOWED_VIEWS[role];
    if (!allowed.includes(activeView)) {
      setActiveViewState(allowed[0]);
    }
  };

  const setActiveView = (view: ViewId) => {
    const allowed = ROLE_ALLOWED_VIEWS[activeRole];
    if (allowed.includes(view)) {
      setActiveViewState(view);
    } else {
      setActiveViewState(allowed[0]);
    }
  };

  // 1. CLIENTS (HU01, RN001)
  const addClient: NitoplastContextValue['addClient'] = (data) => {
    const nombre = data.nombre.trim();
    const documentoNit = data.documentoNit.trim();
    const telefono = data.telefono.trim();
    const direccion = data.direccion.trim();

    if (!nombre || !documentoNit || !telefono || !direccion) {
      return { ok: false, error: 'Complete todos los campos obligatorios del cliente.' };
    }

    const normName = normalizeText(nombre);
    const normDoc = normalizeText(documentoNit);
    const normPhone = normalizeDigits(telefono);

    for (const c of state.clients) {
      if (normalizeText(c.nombre) === normName) {
        return {
          ok: false,
          error: `Cliente duplicado: ya existe "${c.nombre}" con ese mismo nombre.`,
        };
      }
      if (normalizeText(c.documentoNit) === normDoc) {
        return {
          ok: false,
          error: `Documento/NIT duplicado: ya pertenece a "${c.nombre}" (${c.documentoNit}).`,
        };
      }
      if (normPhone && normalizeDigits(c.telefono) === normPhone) {
        return {
          ok: false,
          error: `Teléfono duplicado: el número ${telefono} ya está registrado en "${c.nombre}".`,
        };
      }
    }

    const now = new Date().toISOString();
    const newClient: Client = {
      id: generateId('cli'),
      nombre,
      documentoNit,
      telefono,
      direccion,
      tipoCliente: data.tipoCliente,
      observaciones: data.observaciones?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({ ...prev, clients: [newClient, ...prev.clients] }));
    notify('success', `Cliente "${newClient.nombre}" registrado.`);
    return { ok: true, data: newClient };
  };

  const updateClient: NitoplastContextValue['updateClient'] = (id, data) => {
    const nombre = data.nombre.trim();
    const documentoNit = data.documentoNit.trim();
    const telefono = data.telefono.trim();
    const direccion = data.direccion.trim();

    if (!nombre || !documentoNit || !telefono || !direccion) {
      return { ok: false, error: 'Todos los campos obligatorios deben estar completos.' };
    }

    const normName = normalizeText(nombre);
    const normDoc = normalizeText(documentoNit);
    const normPhone = normalizeDigits(telefono);

    for (const c of state.clients) {
      if (c.id === id) continue;
      if (normalizeText(c.nombre) === normName) {
        return {
          ok: false,
          error: `Cliente duplicado: ya existe "${c.nombre}" con ese nombre.`,
        };
      }
      if (normalizeText(c.documentoNit) === normDoc) {
        return {
          ok: false,
          error: `Documento/NIT duplicado: ya pertenece a "${c.nombre}".`,
        };
      }
      if (normPhone && normalizeDigits(c.telefono) === normPhone) {
        return {
          ok: false,
          error: `Teléfono duplicado: ya está asignado a "${c.nombre}".`,
        };
      }
    }

    let updatedClient: Client | undefined;
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => {
        if (c.id !== id) return c;
        updatedClient = {
          ...c,
          nombre,
          documentoNit,
          telefono,
          direccion,
          tipoCliente: data.tipoCliente,
          observaciones: data.observaciones?.trim() || '',
          updatedAt: new Date().toISOString(),
        };
        return updatedClient;
      }),
    }));

    notify('success', 'Datos del cliente actualizados (se aplicarán a nuevos pedidos).');
    return { ok: true, data: updatedClient };
  };

  const deleteClient: NitoplastContextValue['deleteClient'] = (id) => {
    const hasOrders = state.orders.some((o) => o.clienteId === id && o.estado !== 'Cancelado');
    if (hasOrders) {
      return {
        ok: false,
        error: 'No es posible eliminar un cliente con pedidos activos o históricos registrados.',
      };
    }
    setState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== id),
    }));
    notify('info', 'Cliente eliminado del directorio.');
    return { ok: true };
  };

  // 2. PRODUCTS (HU02, HU06)
  const addProduct: NitoplastContextValue['addProduct'] = (data) => {
    const codigo = data.codigo.trim().toUpperCase();
    const nombre = data.nombre.trim();
    const tamano = data.tamano.trim();
    const calibreMaterial = data.calibreMaterial.trim();
    const color = data.color.trim();

    if (!codigo || !nombre || !tamano || !calibreMaterial || !color) {
      return { ok: false, error: 'Complete código, nombre, tamaño, calibre/material y color.' };
    }
    if (!Number.isFinite(data.precioUnitario) || data.precioUnitario <= 0) {
      return { ok: false, error: 'El precio unitario debe ser un número mayor a 0.' };
    }
    if (!Number.isFinite(data.capacidadDiaria) || data.capacidadDiaria <= 0) {
      return { ok: false, error: 'La capacidad de producción diaria debe ser mayor a 0.' };
    }

    for (const p of state.products) {
      if (normalizeText(p.codigo) === normalizeText(codigo)) {
        return { ok: false, error: `Ya existe un producto con el código ${codigo}.` };
      }
      if (
        p.estado === 'Activo' &&
        data.estado === 'Activo' &&
        normalizeText(p.nombre) === normalizeText(nombre) &&
        normalizeText(p.tamano) === normalizeText(tamano) &&
        normalizeText(p.calibreMaterial) === normalizeText(calibreMaterial) &&
        normalizeText(p.color) === normalizeText(color)
      ) {
        return {
          ok: false,
          error: `Producto duplicado: ya existe "${p.nombre}" (${p.tamano}, ${p.color}) en el catálogo activo.`,
        };
      }
    }

    const newProduct: Product = {
      ...data,
      id: generateId('prod'),
      codigo,
      nombre,
      tamano,
      calibreMaterial,
      color,
      stockReservado: 0,
      stockDefectuoso: 0,
      stockFisico: Math.max(0, Math.round(data.stockFisico || 0)),
      stockMinimo: Math.max(0, Math.round(data.stockMinimo || 0)),
      unidadesPorPaquete: Math.max(1, Math.round(data.unidadesPorPaquete || 1)),
    };

    setState((prev) => ({ ...prev, products: [newProduct, ...prev.products] }));
    notify('success', `Producto "${newProduct.nombre}" agregado al catálogo.`);
    return { ok: true, data: newProduct };
  };

  const updateProduct: NitoplastContextValue['updateProduct'] = (id, data) => {
    const existing = state.products.find((p) => p.id === id);
    if (!existing) return { ok: false, error: 'Producto no encontrado.' };

    const merged: Product = {
      ...existing,
      ...data,
      codigo: (data.codigo ?? existing.codigo).trim().toUpperCase(),
      nombre: (data.nombre ?? existing.nombre).trim(),
      tamano: (data.tamano ?? existing.tamano).trim(),
      calibreMaterial: (data.calibreMaterial ?? existing.calibreMaterial).trim(),
      color: (data.color ?? existing.color).trim(),
    };

    if (!merged.codigo || !merged.nombre || !merged.tamano || !merged.calibreMaterial || !merged.color) {
      return { ok: false, error: 'Complete todos los campos obligatorios del producto.' };
    }
    if (!Number.isFinite(merged.precioUnitario) || merged.precioUnitario <= 0) {
      return { ok: false, error: 'El precio unitario debe ser mayor a 0.' };
    }
    if (!Number.isFinite(merged.capacidadDiaria) || merged.capacidadDiaria <= 0) {
      return { ok: false, error: 'La capacidad diaria debe ser mayor a 0.' };
    }

    for (const p of state.products) {
      if (p.id === id) continue;
      if (normalizeText(p.codigo) === normalizeText(merged.codigo)) {
        return { ok: false, error: `El código ${merged.codigo} ya pertenece a otro producto.` };
      }
      if (
        p.estado === 'Activo' &&
        merged.estado === 'Activo' &&
        normalizeText(p.nombre) === normalizeText(merged.nombre) &&
        normalizeText(p.tamano) === normalizeText(merged.tamano) &&
        normalizeText(p.calibreMaterial) === normalizeText(merged.calibreMaterial) &&
        normalizeText(p.color) === normalizeText(merged.color)
      ) {
        return {
          ok: false,
          error: `Ya existe otro producto activo idéntico (${p.codigo}).`,
        };
      }
    }

    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === id ? merged : p)),
    }));
    notify('success', `Producto "${merged.codigo}" actualizado.`);
    return { ok: true, data: merged };
  };

  const toggleProductStatus = (id: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === id ? { ...p, estado: p.estado === 'Activo' ? 'Inactivo' : 'Activo' } : p
      ),
    }));
  };

  // 3. ORDERS & STOCK RESERVATION (HU03, HU04, HU07, RN001–RN004)
  const createOrder: NitoplastContextValue['createOrder'] = (input) => {
    const client = state.clients.find((c) => c.id === input.clienteId);
    if (!client) {
      return { ok: false, error: 'Debe seleccionar un cliente válido.' };
    }
    if (!input.items.length) {
      return { ok: false, error: 'Agregue al menos un producto al pedido.' };
    }

    // Merge duplicate product rows if any
    const aggregatedMap = new Map<string, number>();
    for (const row of input.items) {
      if (!row.productoId || !Number.isFinite(row.cantidad) || row.cantidad <= 0) {
        return { ok: false, error: 'Todas las cantidades de producto deben ser mayores a 0.' };
      }
      aggregatedMap.set(
        row.productoId,
        (aggregatedMap.get(row.productoId) ?? 0) + Math.round(row.cantidad)
      );
    }

    const totalUnidades = Array.from(aggregatedMap.values()).reduce((sum, q) => sum + q, 0);
    const modalidadEntrega =
      totalUnidades >= state.config.umbralEnvioDomicilio
        ? 'Envío a domicilio'
        : 'Recogida en empresa';

    if (modalidadEntrega === 'Envío a domicilio' && !input.direccionEntrega.trim()) {
      return {
        ok: false,
        error: 'La dirección de entrega es obligatoria para pedidos con envío a domicilio.',
      };
    }

    const orderCode = nextSequentialCode(
      'PED',
      state.orders.map((o) => o.codigo),
      1045
    );
    const nowIso = new Date().toISOString();

    const orderItems: OrderItem[] = [];
    const newMovements: InventoryMovement[] = [];
    const productsCopy = state.products.map((p) => ({ ...p }));
    const shortfalls: { product: Product; missing: number }[] = [];

    for (const [productoId, cantidad] of aggregatedMap.entries()) {
      const prod = productsCopy.find((p) => p.id === productoId);
      if (!prod) {
        return { ok: false, error: 'Uno de los productos seleccionados no existe.' };
      }
      const stockLibre = Math.max(0, prod.stockFisico - prod.stockReservado);
      const reservedNow = Math.min(cantidad, stockLibre);
      const missing = cantidad - reservedNow;

      if (reservedNow > 0) {
        prod.stockReservado += reservedNow;
        newMovements.push({
          id: generateId('mov'),
          fecha: nowIso,
          tipo: 'Reserva Pedido',
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: reservedNow,
          referencia: orderCode,
          actorRol: activeRole,
          nota: `Reserva automática al registrar pedido para ${client.nombre}.`,
        });
      }

      if (missing > 0) {
        shortfalls.push({ product: prod, missing });
      }

      orderItems.push({
        productoId: prod.id,
        productoCodigo: prod.codigo,
        productoNombre: prod.nombre,
        cantidad,
        cantidadReservada: reservedNow,
        precioUnitario: prod.precioUnitario,
        subtotal: cantidad * prod.precioUnitario,
      });
    }

    const subtotal = orderItems.reduce((acc, item) => acc + item.subtotal, 0);
    const tasaIva = state.config.tasaIva;
    const iva = Math.round((subtotal * tasaIva) / 100);
    const total = subtotal + iva;

    let totalPagado = 0;
    const newPayments: Payment[] = [];
    if (input.pagoInicial && input.pagoInicial.monto > 0) {
      const pagoMonto = Math.min(total, Math.round(input.pagoInicial.monto));
      totalPagado = pagoMonto;
      newPayments.push({
        id: generateId('pag'),
        codigo: nextSequentialCode('PAG', state.payments.map((p) => p.codigo), 505),
        pedidoId: '', // updated below
        pedidoCodigo: orderCode,
        clienteId: client.id,
        clienteNombre: client.nombre,
        fecha: nowIso,
        monto: pagoMonto,
        metodoPago: input.pagoInicial.metodoPago,
        referencia: input.pagoInicial.referencia.trim() || 'PAGO-INICIAL',
        observaciones: 'Pago registrado al crear el pedido.',
      });
    }

    const hasShortfall = shortfalls.length > 0;
    const orderId = generateId('ord');
    if (newPayments[0]) {
      newPayments[0].pedidoId = orderId;
    }

    let orderStatus: Order['estado'] = 'Listo para Entrega';
    if (hasShortfall) {
      orderStatus = input.generarProduccionFaltante ? 'En Producción' : 'Confirmado';
    }

    const newOrder: Order = {
      id: orderId,
      codigo: orderCode,
      clienteId: client.id,
      clienteNombre: client.nombre,
      telefonoEntrega: input.telefonoEntrega.trim() || client.telefono,
      direccionEntrega:
        modalidadEntrega === 'Recogida en empresa'
          ? `Planta NITOPLAST — ${state.config.empresaDireccion}`
          : input.direccionEntrega.trim() || client.direccion,
      fechaSolicitud: input.fechaSolicitud || nowIso,
      canal: input.canal,
      condicionPago: input.condicionPago,
      modalidadEntrega,
      estado: orderStatus,
      items: orderItems,
      tasaIva,
      subtotal,
      iva,
      total,
      totalPagado,
      observaciones: input.observaciones?.trim() || '',
      createdAt: nowIso,
    };

    const createdDeliveries: Delivery[] = [];
    if (!hasShortfall) {
      const deliveryCode = nextSequentialCode(
        'ENT',
        state.deliveries.map((d) => d.codigo),
        204
      );
      createdDeliveries.push({
        id: generateId('ent'),
        codigo: deliveryCode,
        pedidoId: orderId,
        pedidoCodigo: orderCode,
        clienteNombre: client.nombre,
        modalidad: modalidadEntrega,
        direccion: newOrder.direccionEntrega,
        telefono: newOrder.telefonoEntrega,
        estado:
          modalidadEntrega === 'Recogida en empresa'
            ? 'En espera de recogida'
            : 'Pendiente de despacho',
        fechaProgramada: addDaysIso(1),
        observaciones:
          total - totalPagado > 0 && input.condicionPago === 'Contra entrega'
            ? `Cobrar contra entrega saldo pendiente.`
            : newOrder.observaciones,
      });
    }

    const createdOPs: ProductionOrder[] = [];
    if (hasShortfall && input.generarProduccionFaltante) {
      const existingOpCodes = state.productionOrders.map((o) => o.codigo);
      shortfalls.forEach((sf, index) => {
        const queuedForProd = state.productionOrders
          .filter(
            (op) =>
              op.productoId === sf.product.id &&
              op.estado !== 'Completada' &&
              op.estado !== 'Cancelada'
          )
          .reduce(
            (sum, op) => sum + Math.max(0, op.cantidadSolicitada - op.unidadesAprobadas),
            0
          );
        const days = computeEstimatedDays(sf.missing, sf.product.capacidadDiaria, queuedForProd);
        const opCode = nextSequentialCode(
          'OP',
          [...existingOpCodes, ...createdOPs.map((o) => o.codigo)],
          303
        );
        const isRoll = sf.product.categoria === 'Rollo Plástico';
        const pelletsKg = Math.max(1, Math.round(sf.missing * (isRoll ? 1.8 : 0.032)));

        createdOPs.push({
          id: generateId('op'),
          codigo: opCode,
          productoId: sf.product.id,
          productoNombre: sf.product.nombre,
          productoCodigo: sf.product.codigo,
          pedidoId: orderId,
          pedidoCodigo: orderCode,
          cantidadSolicitada: sf.missing,
          unidadesAprobadas: 0,
          unidadesDefectuosas: 0,
          estado: 'Pendiente',
          operarioAsignado: OPERATORS_LIST[index % OPERATORS_LIST.length],
          operariosAdicionalesSolicitados: false,
          prioridad: 'Alta',
          fechaCreacion: nowIso,
          fechaLimiteEstimada: addDaysIso(days),
          pelletsEstimadosKg: pelletsKg,
          observaciones: `Fabricación por faltante de ${orderCode} (${days} día(s) est.).`,
        });
      });
    }

    setState((prev) => ({
      ...prev,
      products: productsCopy,
      orders: [newOrder, ...prev.orders],
      deliveries: [...createdDeliveries, ...prev.deliveries],
      productionOrders: [...createdOPs, ...prev.productionOrders],
      payments: [...newPayments, ...prev.payments],
      movements: [...newMovements, ...prev.movements],
    }));

    if (hasShortfall) {
      notify(
        'info',
        createdOPs.length
          ? `Pedido ${orderCode} creado en producción con ${createdOPs.length} orden(es) de fabricación.`
          : `Pedido ${orderCode} confirmado con faltante de inventario.`
      );
    } else {
      notify('success', `Pedido ${orderCode} confirmado y stock reservado (${modalidadEntrega}).`);
    }

    return { ok: true, data: newOrder };
  };

  const generateProductionForOrder: NitoplastContextValue['generateProductionForOrder'] = (
    orderId
  ) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (order.estado === 'Cancelado' || order.estado === 'Finalizado') {
      return { ok: false, error: 'El pedido no admite nuevas órdenes de producción.' };
    }

    const nowIso = new Date().toISOString();
    const createdOPs: ProductionOrder[] = [];
    const existingOpCodes = state.productionOrders.map((o) => o.codigo);

    for (const item of order.items) {
      const missing = item.cantidad - item.cantidadReservada;
      if (missing <= 0) continue;

      const alreadyQueuedForOrder = state.productionOrders
        .filter(
          (op) =>
            op.pedidoId === order.id &&
            op.productoId === item.productoId &&
            op.estado !== 'Completada' &&
            op.estado !== 'Cancelada'
        )
        .reduce((sum, op) => sum + Math.max(0, op.cantidadSolicitada - op.unidadesAprobadas), 0);

      const qtyToProduce = Math.max(0, missing - alreadyQueuedForOrder);
      if (qtyToProduce <= 0) continue;

      const prod = state.products.find((p) => p.id === item.productoId);
      if (!prod) continue;

      const queuedGlobal = state.productionOrders
        .filter(
          (op) =>
            op.productoId === prod.id &&
            op.estado !== 'Completada' &&
            op.estado !== 'Cancelada'
        )
        .reduce((sum, op) => sum + Math.max(0, op.cantidadSolicitada - op.unidadesAprobadas), 0);

      const days = computeEstimatedDays(qtyToProduce, prod.capacidadDiaria, queuedGlobal);
      const opCode = nextSequentialCode(
        'OP',
        [...existingOpCodes, ...createdOPs.map((o) => o.codigo)],
        303
      );
      const isRoll = prod.categoria === 'Rollo Plástico';

      createdOPs.push({
        id: generateId('op'),
        codigo: opCode,
        productoId: prod.id,
        productoNombre: prod.nombre,
        productoCodigo: prod.codigo,
        pedidoId: order.id,
        pedidoCodigo: order.codigo,
        cantidadSolicitada: qtyToProduce,
        unidadesAprobadas: 0,
        unidadesDefectuosas: 0,
        estado: 'Pendiente',
        operarioAsignado: OPERATORS_LIST[createdOPs.length % OPERATORS_LIST.length],
        operariosAdicionalesSolicitados: false,
        prioridad: 'Alta',
        fechaCreacion: nowIso,
        fechaLimiteEstimada: addDaysIso(days),
        pelletsEstimadosKg: Math.max(1, Math.round(qtyToProduce * (isRoll ? 1.8 : 0.032))),
        observaciones: `Orden generada por faltante en ${order.codigo}.`,
      });
    }

    if (createdOPs.length === 0) {
      return {
        ok: false,
        error: 'Este pedido ya tiene todo el faltante cubierto por órdenes de producción activas o stock reservado.',
      };
    }

    setState((prev) => ({
      ...prev,
      productionOrders: [...createdOPs, ...prev.productionOrders],
      orders: prev.orders.map((o) =>
        o.id === orderId ? { ...o, estado: 'En Producción' } : o
      ),
    }));
    notify('success', `Se generaron ${createdOPs.length} orden(es) de producción para ${order.codigo}.`);
    return { ok: true, data: createdOPs };
  };

  const cancelOrder: NitoplastContextValue['cancelOrder'] = (orderId) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (order.estado === 'Entregado' || order.estado === 'Finalizado' || order.estado === 'Cancelado') {
      return { ok: false, error: `No se puede cancelar un pedido en estado "${order.estado}".` };
    }

    const nowIso = new Date().toISOString();
    const productsCopy = state.products.map((p) => ({ ...p }));
    const movementsToAdd: InventoryMovement[] = [];

    for (const item of order.items) {
      if (item.cantidadReservada > 0) {
        const prod = productsCopy.find((p) => p.id === item.productoId);
        if (prod) {
          prod.stockReservado = Math.max(0, prod.stockReservado - item.cantidadReservada);
          movementsToAdd.push({
            id: generateId('mov'),
            fecha: nowIso,
            tipo: 'Liberación Reserva',
            productoId: prod.id,
            productoNombre: prod.nombre,
            cantidad: item.cantidadReservada,
            referencia: order.codigo,
            actorRol: activeRole,
            nota: `Stock reservado liberado por cancelación de ${order.codigo}.`,
          });
        }
      }
    }

    setState((prev) => ({
      ...prev,
      products: productsCopy,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              estado: 'Cancelado',
              items: o.items.map((it) => ({ ...it, cantidadReservada: 0 })),
            }
          : o
      ),
      productionOrders: prev.productionOrders.map((op) =>
        op.pedidoId === orderId && op.estado !== 'Completada' && op.estado !== 'Cancelada'
          ? { ...op, estado: 'Cancelada' }
          : op
      ),
      deliveries: prev.deliveries.map((d) =>
        d.pedidoId === orderId && d.estado !== 'Entregado'
          ? { ...d, estado: 'Cancelado' }
          : d
      ),
      movements: [...movementsToAdd, ...prev.movements],
    }));

    notify('info', `Pedido ${order.codigo} cancelado. Stock reservado liberado.`);
    return { ok: true };
  };

  // 4. PRODUCTION ORDERS (HU05, HU06)
  const createProductionOrder: NitoplastContextValue['createProductionOrder'] = (input) => {
    const prod = state.products.find((p) => p.id === input.productoId);
    if (!prod) return { ok: false, error: 'Producto no encontrado.' };
    if (!Number.isFinite(input.cantidadSolicitada) || input.cantidadSolicitada <= 0) {
      return { ok: false, error: 'La cantidad a fabricar debe ser mayor a 0.' };
    }

    const qty = Math.round(input.cantidadSolicitada);
    const queuedUnits = state.productionOrders
      .filter(
        (op) =>
          op.productoId === prod.id &&
          op.estado !== 'Completada' &&
          op.estado !== 'Cancelada'
      )
      .reduce((sum, op) => sum + Math.max(0, op.cantidadSolicitada - op.unidadesAprobadas), 0);

    const days = computeEstimatedDays(qty, prod.capacidadDiaria, queuedUnits);
    const nowIso = new Date().toISOString();
    const linkedOrder = input.pedidoId
      ? state.orders.find((o) => o.id === input.pedidoId)
      : undefined;

    const opCode = nextSequentialCode(
      'OP',
      state.productionOrders.map((o) => o.codigo),
      303
    );
    const isRoll = prod.categoria === 'Rollo Plástico';

    const newOP: ProductionOrder = {
      id: generateId('op'),
      codigo: opCode,
      productoId: prod.id,
      productoNombre: prod.nombre,
      productoCodigo: prod.codigo,
      pedidoId: linkedOrder?.id,
      pedidoCodigo: linkedOrder?.codigo,
      cantidadSolicitada: qty,
      unidadesAprobadas: 0,
      unidadesDefectuosas: 0,
      estado: 'Pendiente',
      operarioAsignado: input.operarioAsignado || OPERATORS_LIST[0],
      operariosAdicionalesSolicitados: false,
      prioridad: input.prioridad,
      fechaCreacion: nowIso,
      fechaLimiteEstimada: addDaysIso(days),
      pelletsEstimadosKg: Math.max(1, Math.round(qty * (isRoll ? 1.8 : 0.032))),
      observaciones:
        input.observaciones?.trim() ||
        (linkedOrder
          ? `Fabricación vinculada a ${linkedOrder.codigo}.`
          : 'Reposición de inventario habitual.'),
    };

    setState((prev) => ({
      ...prev,
      productionOrders: [newOP, ...prev.productionOrders],
      orders:
        linkedOrder && linkedOrder.estado === 'Confirmado'
          ? prev.orders.map((o) =>
              o.id === linkedOrder.id ? { ...o, estado: 'En Producción' } : o
            )
          : prev.orders,
    }));

    notify('success', `Orden de producción ${opCode} creada (plazo estimado: ${days} día(s)).`);
    return { ok: true, data: newOP };
  };

  const advanceProductionOrder: NitoplastContextValue['advanceProductionOrder'] = (
    opId,
    nextStatus
  ) => {
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };

    let updatedMaterials = state.rawMaterials;
    if (op.estado === 'Pendiente' && nextStatus === 'En Extrusión') {
      const pellet = state.rawMaterials.find((m) => m.tipo === 'Pellets');
      if (pellet) {
        if (pellet.stockActual < op.pelletsEstimadosKg) {
          notify(
            'info',
            `Alerta: stock de ${pellet.nombre} bajo (${pellet.stockActual} kg disponibles para ${op.pelletsEstimadosKg} kg est.).`
          );
        }
        updatedMaterials = state.rawMaterials.map((m) =>
          m.id === pellet.id
            ? { ...m, stockActual: Math.max(0, m.stockActual - op.pelletsEstimadosKg) }
            : m
        );
      }
    }

    setState((prev) => ({
      ...prev,
      rawMaterials: updatedMaterials,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === opId ? { ...o, estado: nextStatus } : o
      ),
    }));

    notify('success', `${op.codigo} actualizada a "${nextStatus}".`);
    return { ok: true };
  };

  const reportProductionUnits: NitoplastContextValue['reportProductionUnits'] = (
    opId,
    approvedDelta,
    defectiveDelta,
    markComplete
  ) => {
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };

    const approved = Math.max(0, Math.round(approvedDelta || 0));
    const defective = Math.max(0, Math.round(defectiveDelta || 0));
    if (approved === 0 && defective === 0 && !markComplete) {
      return { ok: false, error: 'Ingrese unidades aprobadas, defectuosas o marque como completada.' };
    }

    const nowIso = new Date().toISOString();
    const productsCopy = state.products.map((p) => ({ ...p }));
    const prod = productsCopy.find((p) => p.id === op.productoId);
    if (!prod) return { ok: false, error: 'Producto asociado no encontrado.' };

    const movementsToAdd: InventoryMovement[] = [];

    if (approved > 0) {
      prod.stockFisico += approved;
      movementsToAdd.push({
        id: generateId('mov'),
        fecha: nowIso,
        tipo: 'Entrada Producción',
        productoId: prod.id,
        productoNombre: prod.nombre,
        cantidad: approved,
        referencia: op.codigo,
        actorRol: activeRole,
        nota: `Unidades aprobadas en producción (${op.operarioAsignado}).`,
      });
    }

    if (defective > 0) {
      prod.stockDefectuoso += defective;
      movementsToAdd.push({
        id: generateId('mov'),
        fecha: nowIso,
        tipo: 'Merma Calidad',
        productoId: prod.id,
        productoNombre: prod.nombre,
        cantidad: defective,
        referencia: op.codigo,
        actorRol: activeRole,
        nota: 'Unidades defectuosas separadas para reciclaje con proveedor.',
      });
    }

    const newTotalApproved = op.unidadesAprobadas + approved;
    const isFinished = markComplete || newTotalApproved >= op.cantidadSolicitada;
    const nextOpStatus: ProductionStatus = isFinished
      ? 'Completada'
      : op.estado === 'Pendiente'
        ? 'En Extrusión'
        : op.estado;

    let ordersCopy = state.orders;
    let deliveriesCopy = state.deliveries;

    // Auto-reserve newly approved units to linked order if applicable
    if (op.pedidoId && approved > 0) {
      const targetOrder = state.orders.find((o) => o.id === op.pedidoId);
      if (
        targetOrder &&
        targetOrder.estado !== 'Cancelado' &&
        targetOrder.estado !== 'Finalizado' &&
        targetOrder.estado !== 'Entregado'
      ) {
        let remainingToReserveFromBatch = approved;
        const updatedItems = targetOrder.items.map((item) => {
          if (item.productoId !== prod.id) return item;
          const needed = Math.max(0, item.cantidad - item.cantidadReservada);
          const freeStock = Math.max(0, prod.stockFisico - prod.stockReservado);
          const toReserve = Math.min(needed, remainingToReserveFromBatch, freeStock);
          if (toReserve > 0) {
            prod.stockReservado += toReserve;
            remainingToReserveFromBatch -= toReserve;
            movementsToAdd.push({
              id: generateId('mov'),
              fecha: nowIso,
              tipo: 'Reserva Pedido',
              productoId: prod.id,
              productoNombre: prod.nombre,
              cantidad: toReserve,
              referencia: targetOrder.codigo,
              actorRol: activeRole,
              nota: `Asignación automática desde ${op.codigo}.`,
            });
            return { ...item, cantidadReservada: item.cantidadReservada + toReserve };
          }
          return item;
        });

        const allFulfilled = updatedItems.every(
          (it) => it.cantidadReservada >= it.cantidad
        );

        const nextOrderStatus = allFulfilled ? 'Listo para Entrega' : targetOrder.estado;

        ordersCopy = state.orders.map((o) =>
          o.id === targetOrder.id
            ? { ...o, items: updatedItems, estado: nextOrderStatus }
            : o
        );

        if (
          allFulfilled &&
          !state.deliveries.some((d) => d.pedidoId === targetOrder.id && d.estado !== 'Cancelado')
        ) {
          const deliveryCode = nextSequentialCode(
            'ENT',
            state.deliveries.map((d) => d.codigo),
            204
          );
          deliveriesCopy = [
            {
              id: generateId('ent'),
              codigo: deliveryCode,
              pedidoId: targetOrder.id,
              pedidoCodigo: targetOrder.codigo,
              clienteNombre: targetOrder.clienteNombre,
              modalidad: targetOrder.modalidadEntrega,
              direccion: targetOrder.direccionEntrega,
              telefono: targetOrder.telefonoEntrega,
              estado:
                targetOrder.modalidadEntrega === 'Recogida en empresa'
                  ? 'En espera de recogida'
                  : 'Pendiente de despacho',
              fechaProgramada: addDaysIso(1),
              observaciones: `Listo tras completar producción (${op.codigo}).`,
            },
            ...state.deliveries,
          ];
          notify(
            'success',
            `¡Pedido ${targetOrder.codigo} completado en inventario y listo para entrega!`
          );
        }
      }
    }

    setState((prev) => ({
      ...prev,
      products: productsCopy,
      orders: ordersCopy,
      deliveries: deliveriesCopy,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === opId
          ? {
              ...o,
              unidadesAprobadas: newTotalApproved,
              unidadesDefectuosas: o.unidadesDefectuosas + defective,
              estado: nextOpStatus,
            }
          : o
      ),
      movements: [...movementsToAdd, ...prev.movements],
    }));

    notify(
      'success',
      `Avance registrado en ${op.codigo}: +${approved} aprobadas${defective > 0 ? `, +${defective} defectuosas` : ''}.`
    );
    return { ok: true };
  };

  const toggleAdditionalOperators = (opId: string) => {
    setState((prev) => ({
      ...prev,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === opId
          ? {
              ...o,
              operariosAdicionalesSolicitados: !o.operariosAdicionalesSolicitados,
            }
          : o
      ),
    }));
  };

  // 5. INVENTORY & MERMAS
  const adjustProductStock: NitoplastContextValue['adjustProductStock'] = (
    productId,
    deltaFisico,
    nota
  ) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return { ok: false, error: 'Producto no encontrado.' };

    const delta = Math.round(deltaFisico);
    if (!Number.isFinite(delta) || delta === 0) {
      return { ok: false, error: 'Ingrese una cantidad de ajuste distinta de 0.' };
    }
    const newStock = prod.stockFisico + delta;
    if (newStock < prod.stockReservado) {
      return {
        ok: false,
        error: `No puede reducir el stock físico por debajo del stock reservado (${prod.stockReservado} uds).`,
      };
    }

    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, stockFisico: newStock } : p
      ),
      movements: [
        {
          id: generateId('mov'),
          fecha: nowIso,
          tipo: 'Ajuste Manual',
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: delta,
          referencia: 'AJUSTE-INV',
          actorRol: activeRole,
          nota: nota.trim() || 'Ajuste directo de inventario físico.',
        },
        ...prev.movements,
      ],
    }));
    notify('success', `Stock de "${prod.codigo}" ajustado (${delta > 0 ? `+${delta}` : delta}).`);
    return { ok: true };
  };

  const adjustRawMaterialStock: NitoplastContextValue['adjustRawMaterialStock'] = (
    materialId,
    newStock,
    nota
  ) => {
    if (!Number.isFinite(newStock) || newStock < 0) {
      return { ok: false, error: 'La existencia no puede ser negativa.' };
    }
    setState((prev) => ({
      ...prev,
      rawMaterials: prev.rawMaterials.map((m) =>
        m.id === materialId ? { ...m, stockActual: Math.round(newStock * 10) / 10 } : m
      ),
    }));
    notify('success', nota || 'Existencia de materia prima actualizada.');
    return { ok: true };
  };

  const registerDefectiveReturn: NitoplastContextValue['registerDefectiveReturn'] = (input) => {
    if (!input.proveedor.trim()) {
      return { ok: false, error: 'Especifique el proveedor receptor del material reciclable.' };
    }
    const validItems = input.items.filter((i) => i.cantidad > 0);
    if (!validItems.length) {
      return { ok: false, error: 'Seleccione al menos un producto con unidades defectuosas a entregar.' };
    }

    const productsCopy = state.products.map((p) => ({ ...p }));
    const detalleProductos: DefectiveReturnBatch['detalleProductos'] = [];
    const movementsToAdd: InventoryMovement[] = [];
    const nowIso = new Date().toISOString();
    const batchCode = nextSequentialCode(
      'DEV',
      state.defectiveReturns.map((d) => d.codigo),
      15
    );

    let totalUnidades = 0;
    for (const item of validItems) {
      const prod = productsCopy.find((p) => p.id === item.productoId);
      if (!prod) continue;
      const qty = Math.min(prod.stockDefectuoso, Math.round(item.cantidad));
      if (qty <= 0) continue;

      prod.stockDefectuoso -= qty;
      totalUnidades += qty;
      detalleProductos.push({
        productoId: prod.id,
        productoNombre: prod.nombre,
        cantidad: qty,
      });
      movementsToAdd.push({
        id: generateId('mov'),
        fecha: nowIso,
        tipo: 'Devolución Proveedor',
        productoId: prod.id,
        productoNombre: prod.nombre,
        cantidad: -qty,
        referencia: batchCode,
        actorRol: activeRole,
        nota: `Entrega de merma a ${input.proveedor.trim()} para reutilización.`,
      });
    }

    if (totalUnidades === 0) {
      return { ok: false, error: 'No hay unidades defectuosas disponibles para entregar.' };
    }

    const batch: DefectiveReturnBatch = {
      id: generateId('dev'),
      codigo: batchCode,
      fecha: nowIso,
      proveedor: input.proveedor.trim(),
      pesoKgEstimado: Math.max(0.5, Number(input.pesoKgEstimado) || 1),
      detalleProductos,
      totalUnidades,
      observaciones: input.observaciones?.trim() || '',
    };

    setState((prev) => ({
      ...prev,
      products: productsCopy,
      defectiveReturns: [batch, ...prev.defectiveReturns],
      movements: [...movementsToAdd, ...prev.movements],
    }));

    notify(
      'success',
      `Entrega de merma ${batchCode} registrada (${totalUnidades} uds hacia ${batch.proveedor}).`
    );
    return { ok: true, data: batch };
  };

  // 6. DELIVERIES (HU07, HU08)
  const dispatchDelivery: NitoplastContextValue['dispatchDelivery'] = (
    deliveryId,
    conductor,
    vehiculo,
    fechaProgramada
  ) => {
    const del = state.deliveries.find((d) => d.id === deliveryId);
    if (!del) return { ok: false, error: 'Entrega no encontrada.' };

    setState((prev) => ({
      ...prev,
      deliveries: prev.deliveries.map((d) =>
        d.id === deliveryId
          ? {
              ...d,
              estado: 'En proceso de envío',
              conductorAsignado: conductor,
              vehiculo,
              fechaProgramada: fechaProgramada || d.fechaProgramada,
            }
          : d
      ),
      orders: prev.orders.map((o) =>
        o.id === del.pedidoId ? { ...o, estado: 'En Despacho' } : o
      ),
    }));

    notify('success', `Despacho ${del.codigo} asignado a ${conductor} y en ruta.`);
    return { ok: true };
  };

  const confirmDelivery: NitoplastContextValue['confirmDelivery'] = (
    deliveryId,
    fechaHoraEntrega,
    receptorNombre,
    observaciones
  ) => {
    const del = state.deliveries.find((d) => d.id === deliveryId);
    if (!del) return { ok: false, error: 'Registro de entrega no encontrado.' };
    if (!fechaHoraEntrega) {
      return { ok: false, error: 'Debe indicar la fecha y hora exacta de entrega.' };
    }
    if (!receptorNombre.trim()) {
      return { ok: false, error: 'Indique el nombre de quien recibe el pedido.' };
    }

    const order = state.orders.find((o) => o.id === del.pedidoId);
    if (!order) return { ok: false, error: 'Pedido vinculado no encontrado.' };

    const productsCopy = state.products.map((p) => ({ ...p }));
    const movementsToAdd: InventoryMovement[] = [];
    const isoDelivery = new Date(fechaHoraEntrega).toISOString();

    for (const item of order.items) {
      const prod = productsCopy.find((p) => p.id === item.productoId);
      if (prod) {
        prod.stockFisico = Math.max(0, prod.stockFisico - item.cantidad);
        prod.stockReservado = Math.max(0, prod.stockReservado - item.cantidadReservada);
        movementsToAdd.push({
          id: generateId('mov'),
          fecha: isoDelivery,
          tipo: 'Salida Entrega',
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: -item.cantidad,
          referencia: `${order.codigo} / ${del.codigo}`,
          actorRol: activeRole,
          nota: `Entregado a ${receptorNombre.trim()} (${del.modalidad}).`,
        });
      }
    }

    const isPaidInFull = order.totalPagado >= order.total;
    const finalOrderStatus: Order['estado'] = isPaidInFull ? 'Finalizado' : 'Pago Pendiente';

    setState((prev) => ({
      ...prev,
      products: productsCopy,
      deliveries: prev.deliveries.map((d) =>
        d.id === deliveryId
          ? {
              ...d,
              estado: 'Entregado',
              fechaHoraEntrega: isoDelivery,
              receptorNombre: receptorNombre.trim(),
              observaciones: observaciones?.trim() || d.observaciones,
            }
          : d
      ),
      orders: prev.orders.map((o) =>
        o.id === order.id
          ? {
              ...o,
              estado: finalOrderStatus,
              items: o.items.map((it) => ({ ...it, cantidadReservada: 0 })),
            }
          : o
      ),
      movements: [...movementsToAdd, ...prev.movements],
    }));

    notify(
      'success',
      `Entrega ${del.codigo} confirmada. Pedido ${order.codigo} marcado como "${finalOrderStatus}".`
    );
    return { ok: true };
  };

  // 7. PAYMENTS & INVOICES (HU09, HU10)
  const registerPayment: NitoplastContextValue['registerPayment'] = (input) => {
    const order = state.orders.find((o) => o.id === input.pedidoId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (order.estado === 'Cancelado') {
      return { ok: false, error: 'No se pueden registrar pagos a un pedido cancelado.' };
    }

    const saldoPendiente = Math.max(0, order.total - order.totalPagado);
    if (saldoPendiente <= 0) {
      return { ok: false, error: 'Este pedido ya se encuentra pagado en su totalidad.' };
    }
    const monto = Math.round(input.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
      return { ok: false, error: 'El monto del pago debe ser mayor a 0.' };
    }
    if (monto > saldoPendiente) {
      return {
        ok: false,
        error: `El monto supera el saldo pendiente ($${saldoPendiente.toLocaleString('es-CO')}).`,
      };
    }

    const nowIso = new Date().toISOString();
    const newPayment: Payment = {
      id: generateId('pag'),
      codigo: nextSequentialCode('PAG', state.payments.map((p) => p.codigo), 505),
      pedidoId: order.id,
      pedidoCodigo: order.codigo,
      clienteId: order.clienteId,
      clienteNombre: order.clienteNombre,
      fecha: nowIso,
      monto,
      metodoPago: input.metodoPago,
      referencia: input.referencia.trim() || 'SIN-REF',
      observaciones: input.observaciones?.trim() || '',
    };

    const newTotalPaid = order.totalPagado + monto;
    const isNowPaidInFull = newTotalPaid >= order.total;
    const shouldFinalize =
      isNowPaidInFull && (order.estado === 'Entregado' || order.estado === 'Pago Pendiente');

    setState((prev) => ({
      ...prev,
      payments: [newPayment, ...prev.payments],
      orders: prev.orders.map((o) =>
        o.id === order.id
          ? {
              ...o,
              totalPagado: newTotalPaid,
              estado: shouldFinalize ? 'Finalizado' : o.estado,
            }
          : o
      ),
      invoices: prev.invoices.map((inv) =>
        inv.pedidoId === order.id
          ? {
              ...inv,
              estadoPago: isNowPaidInFull ? 'Pagada' : 'Parcial',
            }
          : inv
      ),
    }));

    notify(
      'success',
      `Pago ${newPayment.codigo} registrado${shouldFinalize ? ` — Pedido ${order.codigo} Finalizado` : ''}.`
    );
    return { ok: true, data: newPayment };
  };

  const generateInvoice: NitoplastContextValue['generateInvoice'] = (pedidoId) => {
    const existing = state.invoices.find((inv) => inv.pedidoId === pedidoId);
    if (existing) {
      return { ok: true, data: existing };
    }

    const order = state.orders.find((o) => o.id === pedidoId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (order.estado === 'Cancelado') {
      return { ok: false, error: 'No se puede facturar un pedido cancelado.' };
    }

    const client = state.clients.find((c) => c.id === order.clienteId);
    const num = nextSequentialCode('FAC', state.invoices.map((i) => i.numeroFactura), 90);
    const inv: Invoice = {
      id: generateId('fac'),
      numeroFactura: num,
      pedidoId: order.id,
      pedidoCodigo: order.codigo,
      clienteId: order.clienteId,
      clienteNombre: order.clienteNombre,
      clienteNit: client?.documentoNit || 'N/A',
      clienteDireccion: order.direccionEntrega,
      clienteTelefono: order.telefonoEntrega,
      fechaEmision: new Date().toISOString(),
      items: order.items,
      subtotal: order.subtotal,
      tasaIva: order.tasaIva,
      iva: order.iva,
      total: order.total,
      estadoPago:
        order.totalPagado >= order.total
          ? 'Pagada'
          : order.totalPagado > 0
            ? 'Parcial'
            : 'Pendiente',
    };

    setState((prev) => ({ ...prev, invoices: [inv, ...prev.invoices] }));
    notify('success', `Factura ${inv.numeroFactura} generada para ${order.codigo}.`);
    return { ok: true, data: inv };
  };

  // 8. CONFIG & BACKUP
  const updateConfig: NitoplastContextValue['updateConfig'] = (partial) => {
    if (
      partial.umbralEnvioDomicilio !== undefined &&
      (!Number.isFinite(partial.umbralEnvioDomicilio) || partial.umbralEnvioDomicilio < 1)
    ) {
      return { ok: false, error: 'El umbral de envío debe ser mayor o igual a 1 unidad.' };
    }
    if (
      partial.tasaIva !== undefined &&
      (!Number.isFinite(partial.tasaIva) || partial.tasaIva < 0 || partial.tasaIva > 50)
    ) {
      return { ok: false, error: 'La tasa de IVA debe estar entre 0% y 50%.' };
    }

    setState((prev) => ({
      ...prev,
      config: { ...prev.config, ...partial },
    }));
    notify('success', 'Parámetros globales guardados.');
    return { ok: true };
  };

  const restoreSeedData = () => {
    const fresh = createSeedData();
    setState(fresh);
    notify('info', 'Datos de prueba de NITOPLAST S.A.S. restaurados.');
  };

  const exportJson = () => JSON.stringify(state, null, 2);

  const importJson: NitoplastContextValue['importJson'] = (jsonText) => {
    try {
      const parsed = JSON.parse(jsonText) as NitoplastState;
      if (
        !parsed ||
        !Array.isArray(parsed.clients) ||
        !Array.isArray(parsed.products) ||
        !Array.isArray(parsed.orders) ||
        !parsed.config
      ) {
        return { ok: false, error: 'El archivo JSON no corresponde a un respaldo válido de NITOPLAST.' };
      }
      setState(parsed);
      notify('success', 'Datos importados correctamente desde JSON.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Formato JSON inválido. Verifique el archivo seleccionado.' };
    }
  };

  return (
    <NitoplastContext.Provider
      value={{
        state,
        activeRole,
        setActiveRole,
        activeView,
        setActiveView,
        toasts,
        notify,
        dismissToast,
        addClient,
        updateClient,
        deleteClient,
        addProduct,
        updateProduct,
        toggleProductStatus,
        createOrder,
        cancelOrder,
        generateProductionForOrder,
        createProductionOrder,
        advanceProductionOrder,
        reportProductionUnits,
        toggleAdditionalOperators,
        adjustProductStock,
        adjustRawMaterialStock,
        registerDefectiveReturn,
        dispatchDelivery,
        confirmDelivery,
        registerPayment,
        generateInvoice,
        updateConfig,
        restoreSeedData,
        exportJson,
        importJson,
      }}
    >
      {children}
    </NitoplastContext.Provider>
  );
};

export function useNitoplast(): NitoplastContextValue {
  const ctx = useContext(NitoplastContext);
  if (!ctx) {
    throw new Error('useNitoplast must be used inside NitoplastProvider');
  }
  return ctx;
}
