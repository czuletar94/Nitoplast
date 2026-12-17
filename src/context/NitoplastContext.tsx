import React, { createContext, useContext, useEffect, useState } from 'react';
import { createEmptyData, createSeedData, OPERATORS_LIST } from '../data/seedData';
import {
  Client,
  Delivery,
  DeliveryModality,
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

const STORAGE_KEY = 'nitoplast_erp_state_v2';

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

interface UpdateOrderInput {
  condicionPago: PaymentCondition;
  telefonoEntrega: string;
  direccionEntrega: string;
  observaciones?: string;
  items: { productoId: string; cantidad: number }[];
  generarProduccionFaltante: boolean;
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
  updateClient: (
    id: string,
    data: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>
  ) => ActionResult<Client>;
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
  updateOrder: (orderId: string, input: UpdateOrderInput) => ActionResult<Order>;
  cancelOrder: (orderId: string) => ActionResult;
  generateProductionForOrder: (orderId: string) => ActionResult<ProductionOrder[]>;

  // Production (direct completion, no QC or pellets)
  createProductionOrder: (input: {
    productoId: string;
    cantidadSolicitada: number;
    operarioAsignado: string;
    prioridad: 'Alta' | 'Normal';
    pedidoId?: string;
    observaciones?: string;
  }) => ActionResult<ProductionOrder>;
  startProductionOrder: (opId: string) => ActionResult;
  finishProductionOrder: (opId: string) => ActionResult;
  cancelProductionOrder: (opId: string) => ActionResult;
  toggleAdditionalOperators: (opId: string) => void;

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
  clearAllData: () => void;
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

function normalizeLoadedState(parsed: NitoplastState): NitoplastState {
  return {
    ...parsed,
    config: {
      ...parsed.config,
      umbralEnvioDomicilio:
        parsed.config.umbralEnvioDomicilio === 500 ? 100000 : parsed.config.umbralEnvioDomicilio,
    },
    products: (parsed.products || []).map((p) => {
      const legacy = p as Product & { calibre?: string; calibreMaterial?: string };
      const clean = { ...legacy };
      delete clean.calibre;
      delete clean.calibreMaterial;
      return clean as Product;
    }),
    productionOrders: (parsed.productionOrders || []).map((op) => {
      const legacy = op as ProductionOrder & {
        estado: string;
        pelletsEstimadosKg?: number;
        unidadesAprobadas?: number;
        unidadesDefectuosas?: number;
      };
      const clean = { ...legacy };
      delete clean.pelletsEstimadosKg;
      delete clean.unidadesAprobadas;
      delete clean.unidadesDefectuosas;
      return {
        ...(clean as ProductionOrder),
        estado:
          (legacy.estado as string) === 'Pendiente Control de Calidad'
            ? 'En Producción'
            : (legacy.estado as ProductionOrder['estado']),
      };
    }),
    deliveries: (parsed.deliveries || []).map((d) => {
      const legacy = d as Omit<Delivery, 'estado'> & { estado: string };
      const nextStatus =
        legacy.estado === 'Pendiente de despacho'
          ? 'En proceso de envío'
          : (legacy.estado as Delivery['estado']);
      const cleanObs =
        d.observaciones === 'Listo para entrega tras cobertura de inventario.'
          ? ''
          : d.observaciones;
      return {
        ...d,
        estado: nextStatus,
        observaciones: cleanObs,
      };
    }),
  };
}

function loadInitialState(): NitoplastState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NitoplastState;
      if (parsed && Array.isArray(parsed.clients) && Array.isArray(parsed.products) && parsed.config) {
        return normalizeLoadedState(parsed);
      }
    }
  } catch {
    // Fallback to empty initial state
  }
  return createEmptyData();
}

function nextSequentialCode(
  prefix: string,
  existingCodes: string[],
  startNumber: number,
  padLength = 0
): string {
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
  const nextVal = maxNum + 1;
  const formatted = padLength > 0 ? String(nextVal).padStart(padLength, '0') : String(nextVal);
  return `${prefix}-${formatted}`;
}

export function isActiveProductionStatus(status: ProductionOrder['estado']): boolean {
  return status === 'Pendiente' || status === 'En Producción';
}

/**
 * Reconciles waiting orders ('Confirmado' / 'En Producción') with current free stock and active production orders.
 * Guarantees an order NEVER stays stuck in 'En Producción' when its linked OP finished or when free stock covers it.
 */
function reconcileWaitingOrders(params: {
  orders: Order[];
  products: Product[];
  productionOrders: ProductionOrder[];
  deliveries: Delivery[];
  actorRole: UserRole;
  priorityOrderId?: string;
}): {
  orders: Order[];
  products: Product[];
  deliveries: Delivery[];
  movements: InventoryMovement[];
  newlyReadyOrderCodes: string[];
} {
  const productsCopy = params.products.map((p) => ({ ...p }));
  let ordersCopy = params.orders.map((o) => ({
    ...o,
    items: o.items.map((it) => ({ ...it })),
  }));
  const deliveriesCopy = [...params.deliveries];
  const movementsAdded: InventoryMovement[] = [];
  const newlyReadyOrderCodes: string[] = [];
  const nowIso = new Date().toISOString();

  // Process priority order first, then remaining waiting orders oldest-first
  const waitingOrders = ordersCopy
    .filter((o) => o.estado === 'Confirmado' || o.estado === 'En Producción')
    .sort((a, b) => {
      if (params.priorityOrderId && a.id === params.priorityOrderId) return -1;
      if (params.priorityOrderId && b.id === params.priorityOrderId) return 1;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

  for (const ord of waitingOrders) {
    // Try reserving any available free stock for unreserved quantities on this order
    for (const item of ord.items) {
      const needed = Math.max(0, item.cantidad - item.cantidadReservada);
      if (needed <= 0) continue;

      const prod = productsCopy.find((p) => p.id === item.productoId);
      if (!prod) continue;

      const freeStock = Math.max(0, prod.stockFisico - prod.stockReservado);
      const toReserve = Math.min(needed, freeStock);
      if (toReserve > 0) {
        prod.stockReservado += toReserve;
        item.cantidadReservada += toReserve;
        movementsAdded.push({
          id: generateId('mov'),
          fecha: nowIso,
          tipo: 'Reserva Pedido',
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: toReserve,
          referencia: ord.codigo,
          actorRol: params.actorRole,
          nota: `Reserva automática de inventario para ${ord.codigo}.`,
        });
      }
    }

    const allFulfilled = ord.items.every((it) => it.cantidadReservada >= it.cantidad);
    if (allFulfilled) {
      if (ord.estado !== 'Listo para Entrega') {
        ord.estado = 'Listo para Entrega';
        newlyReadyOrderCodes.push(ord.codigo);
      }

      const hasDelivery = deliveriesCopy.some(
        (d) => d.pedidoId === ord.id && d.estado !== 'Cancelado'
      );
      if (!hasDelivery) {
        const deliveryCode = nextSequentialCode(
          'ENT',
          deliveriesCopy.map((d) => d.codigo),
          201
        );
        deliveriesCopy.unshift({
          id: generateId('ent'),
          codigo: deliveryCode,
          pedidoId: ord.id,
          pedidoCodigo: ord.codigo,
          clienteNombre: ord.clienteNombre,
          modalidad: ord.modalidadEntrega,
          direccion: ord.direccionEntrega,
          telefono: ord.telefonoEntrega,
          estado:
            ord.modalidadEntrega === 'Recogida en empresa'
              ? 'En espera de recogida'
              : 'En proceso de envío',
          fechaProgramada: addDaysIso(1),
          observaciones: ord.observaciones || '',
        });
      }
    } else {
      const hasActiveOP = params.productionOrders.some(
        (op) => op.pedidoId === ord.id && isActiveProductionStatus(op.estado)
      );
      ord.estado = hasActiveOP ? 'En Producción' : 'Confirmado';
    }
  }

  return {
    orders: ordersCopy,
    products: productsCopy,
    deliveries: deliveriesCopy,
    movements: movementsAdded,
    newlyReadyOrderCodes,
  };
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
    }, 4500);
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
    const color = data.color.trim();

    if (!codigo || !nombre || !tamano || !color) {
      return { ok: false, error: 'Complete código, nombre, tamaño y color.' };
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
      color: (data.color ?? existing.color).trim(),
    };

    if (!merged.codigo || !merged.nombre || !merged.tamano || !merged.color) {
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

    const orderCode = nextSequentialCode(
      'PED',
      state.orders.map((o) => o.codigo),
      1001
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

    const modalidadEntrega =
      total >= state.config.umbralEnvioDomicilio
        ? 'Envío a domicilio'
        : 'Recogida en empresa';

    if (modalidadEntrega === 'Envío a domicilio' && !input.direccionEntrega.trim()) {
      return {
        ok: false,
        error: 'La dirección de entrega es obligatoria para pedidos con envío a domicilio.',
      };
    }

    let totalPagado = 0;
    const newPayments: Payment[] = [];
    const orderId = generateId('ord');

    if (input.pagoInicial && input.pagoInicial.monto > 0) {
      const pagoMonto = Math.min(total, Math.round(input.pagoInicial.monto));
      totalPagado = pagoMonto;
      newPayments.push({
        id: generateId('pag'),
        codigo: nextSequentialCode('PAG', state.payments.map((p) => p.codigo), 501),
        pedidoId: orderId,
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
        201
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
            : 'En proceso de envío',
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
            (op) => op.productoId === sf.product.id && isActiveProductionStatus(op.estado)
          )
          .reduce((sum, op) => sum + op.cantidadSolicitada, 0);
        const days = computeEstimatedDays(sf.missing, sf.product.capacidadDiaria, queuedForProd);
        const opCode = nextSequentialCode(
          'OP',
          [...existingOpCodes, ...createdOPs.map((o) => o.codigo)],
          301
        );

        createdOPs.push({
          id: generateId('op'),
          codigo: opCode,
          productoId: sf.product.id,
          productoNombre: sf.product.nombre,
          productoCodigo: sf.product.codigo,
          pedidoId: orderId,
          pedidoCodigo: orderCode,
          cantidadSolicitada: sf.missing,
          estado: 'Pendiente',
          operarioAsignado: OPERATORS_LIST[index % OPERATORS_LIST.length],
          operariosAdicionalesSolicitados: false,
          prioridad: 'Alta',
          fechaCreacion: nowIso,
          fechaLimiteEstimada: addDaysIso(days),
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
          : `Pedido ${orderCode} confirmado con déficit de inventario.`
      );
    } else {
      notify('success', `Pedido ${orderCode} confirmado y stock reservado (${modalidadEntrega}).`);
    }

    return { ok: true, data: newOrder };
  };

  const updateOrder: NitoplastContextValue['updateOrder'] = (orderId, input) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (order.estado === 'Finalizado' || order.estado === 'Cancelado') {
      return { ok: false, error: `No se puede editar un pedido en estado "${order.estado}".` };
    }
    if (!input.items.length) {
      return { ok: false, error: 'El pedido debe tener al menos un producto.' };
    }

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

    const nowIso = new Date().toISOString();
    const productsCopy = state.products.map((p) => ({ ...p }));
    const movementsToAdd: InventoryMovement[] = [];

    // Pre-calculate totals to determine economic delivery modality
    let preSubtotal = 0;
    for (const [productoId, cantidad] of aggregatedMap.entries()) {
      const prod = productsCopy.find((p) => p.id === productoId);
      if (!prod) {
        return { ok: false, error: 'Uno de los productos seleccionados no existe.' };
      }
      const existingItem = order.items.find((it) => it.productoId === productoId);
      const unitPrice = existingItem ? existingItem.precioUnitario : prod.precioUnitario;
      preSubtotal += cantidad * unitPrice;
    }

    const tasaIva = state.config.tasaIva;
    const iva = Math.round((preSubtotal * tasaIva) / 100);
    const total = preSubtotal + iva;
    const modalidadEntrega: DeliveryModality =
      total >= state.config.umbralEnvioDomicilio
        ? 'Envío a domicilio'
        : 'Recogida en empresa';

    if (modalidadEntrega === 'Envío a domicilio' && !input.direccionEntrega.trim()) {
      return {
        ok: false,
        error: 'La dirección de entrega es obligatoria para pedidos con envío a domicilio.',
      };
    }

    const resolvedAddress =
      modalidadEntrega === 'Recogida en empresa'
        ? `Planta NITOPLAST — ${state.config.empresaDireccion}`
        : input.direccionEntrega.trim();
    const resolvedPhone = input.telefonoEntrega.trim() || order.telefonoEntrega;

    const alreadyDelivered =
      order.estado === 'Entregado' || order.estado === 'Pago Pendiente';

    if (alreadyDelivered) {
      // Adjust physical stock by delta between old and new quantities
      for (const oldItem of order.items) {
        const newQty = aggregatedMap.get(oldItem.productoId) ?? 0;
        const delta = oldItem.cantidad - newQty;
        if (delta !== 0) {
          const prod = productsCopy.find((p) => p.id === oldItem.productoId);
          if (prod) {
            const nextFisico = prod.stockFisico + delta;
            if (nextFisico < prod.stockReservado) {
              return {
                ok: false,
                error: `Stock insuficiente para incrementar "${prod.nombre}".`,
              };
            }
            prod.stockFisico = nextFisico;
            movementsToAdd.push({
              id: generateId('mov'),
              fecha: nowIso,
              tipo: 'Ajuste Manual',
              productoId: prod.id,
              productoNombre: prod.nombre,
              cantidad: delta,
              referencia: order.codigo,
              actorRol: activeRole,
              nota: `Ajuste por edición de pedido ${order.codigo}.`,
            });
          }
        }
      }
      for (const [productoId, newQty] of aggregatedMap.entries()) {
        if (!order.items.some((it) => it.productoId === productoId)) {
          const prod = productsCopy.find((p) => p.id === productoId)!;
          const libre = Math.max(0, prod.stockFisico - prod.stockReservado);
          if (newQty > libre) {
            return {
              ok: false,
              error: `Stock libre insuficiente para "${prod.nombre}" (disp: ${libre}).`,
            };
          }
          prod.stockFisico -= newQty;
          movementsToAdd.push({
            id: generateId('mov'),
            fecha: nowIso,
            tipo: 'Salida Entrega',
            productoId: prod.id,
            productoNombre: prod.nombre,
            cantidad: -newQty,
            referencia: order.codigo,
            actorRol: activeRole,
            nota: `Producto agregado en edición de pedido ${order.codigo}.`,
          });
        }
      }

      const newItems: OrderItem[] = Array.from(aggregatedMap.entries()).map(([productoId, cantidad]) => {
        const prod = productsCopy.find((p) => p.id === productoId)!;
        const existingItem = order.items.find((it) => it.productoId === productoId);
        const unitPrice = existingItem ? existingItem.precioUnitario : prod.precioUnitario;
        return {
          productoId: prod.id,
          productoCodigo: prod.codigo,
          productoNombre: prod.nombre,
          cantidad,
          cantidadReservada: 0,
          precioUnitario: unitPrice,
          subtotal: cantidad * unitPrice,
        };
      });

      const newOrderStatus: Order['estado'] =
        order.totalPagado >= total ? 'Finalizado' : 'Pago Pendiente';

      const updatedOrder: Order = {
        ...order,
        condicionPago: input.condicionPago,
        modalidadEntrega,
        telefonoEntrega: resolvedPhone,
        direccionEntrega: resolvedAddress,
        observaciones: input.observaciones?.trim() || '',
        items: newItems,
        tasaIva,
        subtotal: preSubtotal,
        iva,
        total,
        estado: newOrderStatus,
      };

      setState((prev) => ({
        ...prev,
        products: productsCopy,
        orders: prev.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
        invoices: prev.invoices.map((inv) =>
          inv.pedidoId === orderId
            ? {
                ...inv,
                items: newItems,
                subtotal: preSubtotal,
                tasaIva,
                iva,
                total,
                clienteDireccion: resolvedAddress,
                clienteTelefono: resolvedPhone,
                estadoPago:
                  updatedOrder.totalPagado >= total
                    ? 'Pagada'
                    : updatedOrder.totalPagado > 0
                      ? 'Parcial'
                      : 'Pendiente',
              }
            : inv
        ),
        movements: [...movementsToAdd, ...prev.movements],
      }));

      notify('success', `Pedido ${order.codigo} actualizado correctamente.`);
      return { ok: true, data: updatedOrder };
    }

    // Pre-delivery order edit:
    // 1. Release previous reservations back to free stock
    for (const oldItem of order.items) {
      if (oldItem.cantidadReservada > 0) {
        const prod = productsCopy.find((p) => p.id === oldItem.productoId);
        if (prod) {
          prod.stockReservado = Math.max(0, prod.stockReservado - oldItem.cantidadReservada);
          movementsToAdd.push({
            id: generateId('mov'),
            fecha: nowIso,
            tipo: 'Liberación Reserva',
            productoId: prod.id,
            productoNombre: prod.nombre,
            cantidad: oldItem.cantidadReservada,
            referencia: order.codigo,
            actorRol: activeRole,
            nota: `Liberación previa de reserva por edición de ${order.codigo}.`,
          });
        }
      }
    }

    // 2. Reserve available free stock for the updated items
    const newItems: OrderItem[] = [];
    const shortfallsMap = new Map<string, { product: Product; missing: number }>();

    for (const [productoId, cantidad] of aggregatedMap.entries()) {
      const prod = productsCopy.find((p) => p.id === productoId)!;
      const existingItem = order.items.find((it) => it.productoId === productoId);
      const unitPrice = existingItem ? existingItem.precioUnitario : prod.precioUnitario;

      const stockLibre = Math.max(0, prod.stockFisico - prod.stockReservado);
      const reservedNow = Math.min(cantidad, stockLibre);
      const missing = cantidad - reservedNow;

      if (reservedNow > 0) {
        prod.stockReservado += reservedNow;
        movementsToAdd.push({
          id: generateId('mov'),
          fecha: nowIso,
          tipo: 'Reserva Pedido',
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: reservedNow,
          referencia: order.codigo,
          actorRol: activeRole,
          nota: `Reserva actualizada tras edición de ${order.codigo}.`,
        });
      }

      if (missing > 0) {
        shortfallsMap.set(prod.id, { product: prod, missing });
      }

      newItems.push({
        productoId: prod.id,
        productoCodigo: prod.codigo,
        productoNombre: prod.nombre,
        cantidad,
        cantidadReservada: reservedNow,
        precioUnitario: unitPrice,
        subtotal: cantidad * unitPrice,
      });
    }

    // 3. Synchronize linked active Production Orders ('Pendiente' | 'En Producción')
    const handledProductsWithOP = new Set<string>();
    const updatedOPs = state.productionOrders.map((op) => {
      if (op.pedidoId !== order.id || !isActiveProductionStatus(op.estado)) {
        return op;
      }

      const sf = shortfallsMap.get(op.productoId);
      if (!sf || sf.missing <= 0 || handledProductsWithOP.has(op.productoId)) {
        // Free stock now covers this item or item was removed -> cancel OP
        return {
          ...op,
          estado: 'Cancelada' as const,
          observaciones: `Cancelada automáticamente al editar ${order.codigo} (stock cubierto o ítem modificado).`,
        };
      }

      handledProductsWithOP.add(op.productoId);
      const otherQueued = state.productionOrders
        .filter(
          (other) =>
            other.id !== op.id &&
            other.productoId === sf.product.id &&
            isActiveProductionStatus(other.estado)
        )
        .reduce((sum, other) => sum + other.cantidadSolicitada, 0);
      const days = computeEstimatedDays(sf.missing, sf.product.capacidadDiaria, otherQueued);

      return {
        ...op,
        cantidadSolicitada: sf.missing,
        fechaLimiteEstimada: addDaysIso(days),
        observaciones: `Cantidad ajustada a ${sf.missing} uds tras edición de ${order.codigo} (${days} día(s) est.).`,
      };
    });

    // Create new OP for newly missing items that had no active OP if requested
    const createdOPs: ProductionOrder[] = [];
    if (input.generarProduccionFaltante) {
      const existingOpCodes = updatedOPs.map((o) => o.codigo);
      let opIdx = 0;
      for (const [prodId, sf] of shortfallsMap.entries()) {
        if (handledProductsWithOP.has(prodId)) continue;
        const queuedForProd = [...updatedOPs, ...createdOPs]
          .filter((op) => op.productoId === sf.product.id && isActiveProductionStatus(op.estado))
          .reduce((sum, op) => sum + op.cantidadSolicitada, 0);
        const days = computeEstimatedDays(sf.missing, sf.product.capacidadDiaria, queuedForProd);
        const opCode = nextSequentialCode(
          'OP',
          [...existingOpCodes, ...createdOPs.map((o) => o.codigo)],
          301
        );
        createdOPs.push({
          id: generateId('op'),
          codigo: opCode,
          productoId: sf.product.id,
          productoNombre: sf.product.nombre,
          productoCodigo: sf.product.codigo,
          pedidoId: order.id,
          pedidoCodigo: order.codigo,
          cantidadSolicitada: sf.missing,
          estado: 'Pendiente',
          operarioAsignado: OPERATORS_LIST[opIdx % OPERATORS_LIST.length],
          operariosAdicionalesSolicitados: false,
          prioridad: 'Alta',
          fechaCreacion: nowIso,
          fechaLimiteEstimada: addDaysIso(days),
          observaciones: `Fabricación por faltante tras editar ${order.codigo} (${days} día(s) est.).`,
        });
        opIdx++;
      }
    }

    const allProductionOrders = [...createdOPs, ...updatedOPs];
    const allFulfilled = newItems.every((it) => it.cantidadReservada >= it.cantidad);
    const hasActiveOP = allProductionOrders.some(
      (op) => op.pedidoId === order.id && isActiveProductionStatus(op.estado)
    );

    let nextOrderStatus: Order['estado'];
    if (allFulfilled) {
      nextOrderStatus =
        order.estado === 'En Despacho' && modalidadEntrega === 'Envío a domicilio'
          ? 'En Despacho'
          : 'Listo para Entrega';
    } else {
      nextOrderStatus = hasActiveOP ? 'En Producción' : 'Confirmado';
    }

    // 4. Sync linked Delivery
    let deliveriesCopy = state.deliveries.map((d) => {
      if (d.pedidoId !== order.id || d.estado === 'Entregado' || d.estado === 'Cancelado') {
        return d;
      }
      if (!allFulfilled) {
        return { ...d, estado: 'Cancelado' as const };
      }
      return {
        ...d,
        modalidad: modalidadEntrega,
        direccion: resolvedAddress,
        telefono: resolvedPhone,
        estado:
          modalidadEntrega === 'Recogida en empresa'
            ? ('En espera de recogida' as const)
            : ('En proceso de envío' as const),
      };
    });

    if (
      allFulfilled &&
      !deliveriesCopy.some((d) => d.pedidoId === order.id && d.estado !== 'Cancelado')
    ) {
      deliveriesCopy = [
        {
          id: generateId('ent'),
          codigo: nextSequentialCode('ENT', deliveriesCopy.map((d) => d.codigo), 201),
          pedidoId: order.id,
          pedidoCodigo: order.codigo,
          clienteNombre: order.clienteNombre,
          modalidad: modalidadEntrega,
          direccion: resolvedAddress,
          telefono: resolvedPhone,
          estado:
            modalidadEntrega === 'Recogida en empresa'
              ? 'En espera de recogida'
              : 'En proceso de envío',
          fechaProgramada: addDaysIso(1),
          observaciones: input.observaciones?.trim() || '',
        },
        ...deliveriesCopy,
      ];
    }

    const updatedOrder: Order = {
      ...order,
      condicionPago: input.condicionPago,
      modalidadEntrega,
      telefonoEntrega: resolvedPhone,
      direccionEntrega: resolvedAddress,
      observaciones: input.observaciones?.trim() || '',
      items: newItems,
      tasaIva,
      subtotal: preSubtotal,
      iva,
      total,
      estado: nextOrderStatus,
    };

    const ordersWithUpdate = state.orders.map((o) => (o.id === orderId ? updatedOrder : o));

    // Reconcile any other waiting orders in case freed stock can cover them
    const reconciled = reconcileWaitingOrders({
      orders: ordersWithUpdate,
      products: productsCopy,
      productionOrders: allProductionOrders,
      deliveries: deliveriesCopy,
      actorRole: activeRole,
    });

    setState((prev) => ({
      ...prev,
      products: reconciled.products,
      orders: reconciled.orders,
      productionOrders: allProductionOrders,
      deliveries: reconciled.deliveries,
      invoices: prev.invoices.map((inv) =>
        inv.pedidoId === orderId
          ? {
              ...inv,
              items: newItems,
              subtotal: preSubtotal,
              tasaIva,
              iva,
              total,
              clienteDireccion: resolvedAddress,
              clienteTelefono: resolvedPhone,
              estadoPago:
                updatedOrder.totalPagado >= total
                  ? 'Pagada'
                  : updatedOrder.totalPagado > 0
                    ? 'Parcial'
                    : 'Pendiente',
            }
          : inv
      ),
      movements: [...reconciled.movements, ...movementsToAdd, ...prev.movements],
    }));

    notify(
      'success',
      `Pedido ${order.codigo} actualizado (${nextOrderStatus} · ${modalidadEntrega}).`
    );
    return { ok: true, data: updatedOrder };
  };

  const generateProductionForOrder: NitoplastContextValue['generateProductionForOrder'] = (
    orderId
  ) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (
      order.estado === 'Cancelado' ||
      order.estado === 'Finalizado' ||
      order.estado === 'Entregado' ||
      order.estado === 'Pago Pendiente'
    ) {
      return { ok: false, error: 'El pedido no admite nuevas órdenes de producción.' };
    }

    const nowIso = new Date().toISOString();
    const productsCopy = state.products.map((p) => ({ ...p }));
    const movementsToAdd: InventoryMovement[] = [];
    const createdOPs: ProductionOrder[] = [];
    const existingOpCodes = state.productionOrders.map((o) => o.codigo);

    // First reserve any newly available free stock for items of this order
    const updatedOrderItems = order.items.map((item) => {
      const stillUnreserved = Math.max(0, item.cantidad - item.cantidadReservada);
      if (stillUnreserved <= 0) return item;

      const prod = productsCopy.find((p) => p.id === item.productoId);
      if (!prod) return item;

      const freeStock = Math.max(0, prod.stockFisico - prod.stockReservado);
      const toReserveNow = Math.min(stillUnreserved, freeStock);
      if (toReserveNow > 0) {
        prod.stockReservado += toReserveNow;
        movementsToAdd.push({
          id: generateId('mov'),
          fecha: nowIso,
          tipo: 'Reserva Pedido',
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: toReserveNow,
          referencia: order.codigo,
          actorRol: activeRole,
          nota: `Reserva de stock libre disponible para ${order.codigo}.`,
        });
        return { ...item, cantidadReservada: item.cantidadReservada + toReserveNow };
      }
      return item;
    });

    for (const item of updatedOrderItems) {
      const missingAfterStock = Math.max(0, item.cantidad - item.cantidadReservada);
      if (missingAfterStock <= 0) continue;

      const alreadyQueuedForOrder = state.productionOrders
        .filter(
          (op) =>
            op.pedidoId === order.id &&
            op.productoId === item.productoId &&
            isActiveProductionStatus(op.estado)
        )
        .reduce((sum, op) => sum + op.cantidadSolicitada, 0);

      const qtyToProduce = Math.max(0, missingAfterStock - alreadyQueuedForOrder);
      if (qtyToProduce <= 0) continue;

      const prod = productsCopy.find((p) => p.id === item.productoId);
      if (!prod) continue;

      const queuedGlobal = state.productionOrders
        .filter((op) => op.productoId === prod.id && isActiveProductionStatus(op.estado))
        .reduce((sum, op) => sum + op.cantidadSolicitada, 0);

      const days = computeEstimatedDays(qtyToProduce, prod.capacidadDiaria, queuedGlobal);
      const opCode = nextSequentialCode(
        'OP',
        [...existingOpCodes, ...createdOPs.map((o) => o.codigo)],
        301
      );

      createdOPs.push({
        id: generateId('op'),
        codigo: opCode,
        productoId: prod.id,
        productoNombre: prod.nombre,
        productoCodigo: prod.codigo,
        pedidoId: order.id,
        pedidoCodigo: order.codigo,
        cantidadSolicitada: qtyToProduce,
        estado: 'Pendiente',
        operarioAsignado: OPERATORS_LIST[createdOPs.length % OPERATORS_LIST.length],
        operariosAdicionalesSolicitados: false,
        prioridad: 'Alta',
        fechaCreacion: nowIso,
        fechaLimiteEstimada: addDaysIso(days),
        observaciones: `Orden generada desde pedido ${order.codigo} por ${qtyToProduce} uds faltantes.`,
      });
    }

    const allFulfilledNow = updatedOrderItems.every((it) => it.cantidadReservada >= it.cantidad);

    if (allFulfilledNow) {
      const deliveriesCopy = [...state.deliveries];
      if (!deliveriesCopy.some((d) => d.pedidoId === order.id && d.estado !== 'Cancelado')) {
        deliveriesCopy.unshift({
          id: generateId('ent'),
          codigo: nextSequentialCode('ENT', deliveriesCopy.map((d) => d.codigo), 201),
          pedidoId: order.id,
          pedidoCodigo: order.codigo,
          clienteNombre: order.clienteNombre,
          modalidad: order.modalidadEntrega,
          direccion: order.direccionEntrega,
          telefono: order.telefonoEntrega,
          estado:
            order.modalidadEntrega === 'Recogida en empresa'
              ? 'En espera de recogida'
              : 'En proceso de envío',
          fechaProgramada: addDaysIso(1),
          observaciones: order.observaciones || '',
        });
      }

      setState((prev) => ({
        ...prev,
        products: productsCopy,
        deliveries: deliveriesCopy,
        orders: prev.orders.map((o) =>
          o.id === order.id
            ? { ...o, items: updatedOrderItems, estado: 'Listo para Entrega' }
            : o
        ),
        movements: [...movementsToAdd, ...prev.movements],
      }));
      notify('success', `El inventario libre cubrió todo el pedido ${order.codigo}. Pasó a Listo para Entrega.`);
      return { ok: true, data: [] };
    }

    if (createdOPs.length === 0) {
      return {
        ok: false,
        error: 'El faltante de este pedido ya está cubierto por órdenes de producción activas.',
      };
    }

    setState((prev) => ({
      ...prev,
      products: productsCopy,
      productionOrders: [...createdOPs, ...prev.productionOrders],
      orders: prev.orders.map((o) =>
        o.id === orderId ? { ...o, items: updatedOrderItems, estado: 'En Producción' } : o
      ),
      movements: [...movementsToAdd, ...prev.movements],
    }));
    notify(
      'success',
      `Se creó ${createdOPs.map((op) => op.codigo).join(', ')} para ${order.codigo}. Pedido actualizado a En Producción.`
    );
    return { ok: true, data: createdOPs };
  };

  const cancelOrder: NitoplastContextValue['cancelOrder'] = (orderId) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (
      order.estado === 'Entregado' ||
      order.estado === 'Pago Pendiente' ||
      order.estado === 'Finalizado' ||
      order.estado === 'Cancelado'
    ) {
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

    const updatedOrdersPreReconcile = state.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            estado: 'Cancelado' as const,
            items: o.items.map((it) => ({ ...it, cantidadReservada: 0 })),
          }
        : o
    );
    const updatedOPs = state.productionOrders.map((op) =>
      op.pedidoId === orderId && isActiveProductionStatus(op.estado)
        ? { ...op, estado: 'Cancelada' as const }
        : op
    );
    const updatedDeliveriesPre = state.deliveries.map((d) =>
      d.pedidoId === orderId && d.estado !== 'Entregado'
        ? { ...d, estado: 'Cancelado' as const }
        : d
    );

    const reconciled = reconcileWaitingOrders({
      orders: updatedOrdersPreReconcile,
      products: productsCopy,
      productionOrders: updatedOPs,
      deliveries: updatedDeliveriesPre,
      actorRole: activeRole,
    });

    setState((prev) => ({
      ...prev,
      products: reconciled.products,
      orders: reconciled.orders,
      productionOrders: updatedOPs,
      deliveries: reconciled.deliveries,
      movements: [...reconciled.movements, ...movementsToAdd, ...prev.movements],
    }));

    notify('info', `Pedido ${order.codigo} cancelado. Stock reservado liberado.`);
    return { ok: true };
  };

  // 4. PRODUCTION ORDERS (DIRECT COMPLETION WITHOUT QC OR PELLETS)
  const createProductionOrder: NitoplastContextValue['createProductionOrder'] = (input) => {
    const prod = state.products.find((p) => p.id === input.productoId);
    if (!prod) return { ok: false, error: 'Producto no encontrado.' };
    if (!Number.isFinite(input.cantidadSolicitada) || input.cantidadSolicitada <= 0) {
      return { ok: false, error: 'La cantidad a fabricar debe ser mayor a 0.' };
    }

    const qty = Math.round(input.cantidadSolicitada);
    const queuedUnits = state.productionOrders
      .filter((op) => op.productoId === prod.id && isActiveProductionStatus(op.estado))
      .reduce((sum, op) => sum + op.cantidadSolicitada, 0);

    const days = computeEstimatedDays(qty, prod.capacidadDiaria, queuedUnits);
    const nowIso = new Date().toISOString();
    const linkedOrder = input.pedidoId
      ? state.orders.find((o) => o.id === input.pedidoId)
      : undefined;

    const opCode = nextSequentialCode(
      'OP',
      state.productionOrders.map((o) => o.codigo),
      301
    );

    const newOP: ProductionOrder = {
      id: generateId('op'),
      codigo: opCode,
      productoId: prod.id,
      productoNombre: prod.nombre,
      productoCodigo: prod.codigo,
      pedidoId: linkedOrder?.id,
      pedidoCodigo: linkedOrder?.codigo,
      cantidadSolicitada: qty,
      estado: 'Pendiente',
      operarioAsignado: input.operarioAsignado || OPERATORS_LIST[0],
      operariosAdicionalesSolicitados: false,
      prioridad: input.prioridad,
      fechaCreacion: nowIso,
      fechaLimiteEstimada: addDaysIso(days),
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

  const startProductionOrder: NitoplastContextValue['startProductionOrder'] = (opId) => {
    if (activeRole !== 'Operario') {
      const msg = 'Solo los operarios pueden iniciar una orden de producción.';
      notify('error', msg);
      return { ok: false, error: msg };
    }
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };
    if (op.estado !== 'Pendiente') {
      return { ok: false, error: 'Solo se pueden iniciar órdenes en estado Pendiente.' };
    }

    setState((prev) => ({
      ...prev,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === opId ? { ...o, estado: 'En Producción' } : o
      ),
    }));
    notify('success', `${op.codigo} iniciada (En Producción).`);
    return { ok: true };
  };

  const finishProductionOrder: NitoplastContextValue['finishProductionOrder'] = (opId) => {
    if (activeRole !== 'Operario') {
      const msg = 'Solo los operarios pueden marcar una orden de producción como completada.';
      notify('error', msg);
      return { ok: false, error: msg };
    }
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };
    if (op.estado !== 'En Producción') {
      return {
        ok: false,
        error: 'La orden debe estar "En Producción" para marcarla como Finalizada.',
      };
    }

    const nowIso = new Date().toISOString();
    const productsCopy = state.products.map((p) => ({ ...p }));
    const prod = productsCopy.find((p) => p.id === op.productoId);
    if (!prod) return { ok: false, error: 'Producto asociado no encontrado.' };

    const producedQty = Math.max(0, Math.round(op.cantidadSolicitada));
    prod.stockFisico += producedQty;

    const entryMovement: InventoryMovement = {
      id: generateId('mov'),
      fecha: nowIso,
      tipo: 'Entrada Producción',
      productoId: prod.id,
      productoNombre: prod.nombre,
      cantidad: producedQty,
      referencia: op.codigo,
      actorRol: activeRole,
      nota: `Orden ${op.codigo} finalizada (+${producedQty} uds ingresadas a stock físico).`,
    };

    const updatedProductionOrders = state.productionOrders.map((o) =>
      o.id === opId ? { ...o, estado: 'Finalizada' as const } : o
    );

    const reconciled = reconcileWaitingOrders({
      orders: state.orders,
      products: productsCopy,
      productionOrders: updatedProductionOrders,
      deliveries: state.deliveries,
      actorRole: activeRole,
      priorityOrderId: op.pedidoId,
    });

    setState((prev) => ({
      ...prev,
      products: reconciled.products,
      orders: reconciled.orders,
      deliveries: reconciled.deliveries,
      productionOrders: updatedProductionOrders,
      movements: [...reconciled.movements, entryMovement, ...prev.movements],
    }));

    if (reconciled.newlyReadyOrderCodes.length > 0) {
      notify(
        'success',
        `${op.codigo} finalizada (+${producedQty} uds en inventario). Pedido(s) ${reconciled.newlyReadyOrderCodes.join(', ')} listo(s) para entrega.`
      );
    } else {
      notify(
        'success',
        `${op.codigo} finalizada: +${producedQty} uds sumadas al inventario físico.`
      );
    }
    return { ok: true };
  };

  const cancelProductionOrder: NitoplastContextValue['cancelProductionOrder'] = (opId) => {
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };
    if (op.estado === 'Finalizada' || op.estado === 'Cancelada') {
      return { ok: false, error: 'No se puede cancelar una orden ya finalizada o cancelada.' };
    }

    const updatedOPs = state.productionOrders.map((o) =>
      o.id === opId ? { ...o, estado: 'Cancelada' as const } : o
    );

    const reconciled = reconcileWaitingOrders({
      orders: state.orders,
      products: state.products,
      productionOrders: updatedOPs,
      deliveries: state.deliveries,
      actorRole: activeRole,
      priorityOrderId: op.pedidoId,
    });

    setState((prev) => ({
      ...prev,
      products: reconciled.products,
      orders: reconciled.orders,
      deliveries: reconciled.deliveries,
      productionOrders: updatedOPs,
      movements: [...reconciled.movements, ...prev.movements],
    }));

    notify(
      'info',
      op.pedidoCodigo
        ? `Orden ${op.codigo} cancelada. El pedido ${op.pedidoCodigo} volvió a estado que requiere producción.`
        : `Orden ${op.codigo} cancelada.`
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

  // 5. INVENTORY (managed via production entries, order reservations and delivery exits)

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
    if (del.estado === 'Entregado' || del.estado === 'Cancelado') {
      return { ok: false, error: 'Esta entrega ya fue finalizada o cancelada.' };
    }
    if (del.estado === 'En proceso de envío' && activeRole !== 'Repartidor') {
      const msg = 'Solo el conductor (Repartidor) puede confirmar la entrega de pedidos en proceso de envío.';
      notify('error', msg);
      return { ok: false, error: msg };
    }
    if (del.modalidad === 'Recogida en empresa' && activeRole === 'Repartidor') {
      const msg = 'Las entregas para recogida en planta NITOPLAST no corresponden al repartidor.';
      notify('error', msg);
      return { ok: false, error: msg };
    }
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
      codigo: nextSequentialCode('PAG', state.payments.map((p) => p.codigo), 501),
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
    const order = state.orders.find((o) => o.id === pedidoId);
    if (!order) return { ok: false, error: 'Pedido no encontrado.' };
    if (order.estado === 'Cancelado') {
      return { ok: false, error: 'No se puede facturar un pedido cancelado.' };
    }

    const client = state.clients.find((c) => c.id === order.clienteId);
    if (!client || !client.documentoNit?.trim() || !client.direccion?.trim()) {
      return {
        ok: false,
        error:
          'Para generar la factura, el cliente debe tener Documento/NIT y Dirección completos en su ficha.',
      };
    }

    const pagoStatus: Invoice['estadoPago'] =
      order.totalPagado >= order.total
        ? 'Pagada'
        : order.totalPagado > 0
          ? 'Parcial'
          : 'Pendiente';

    const existing = state.invoices.find((inv) => inv.pedidoId === pedidoId);
    if (existing) {
      const refreshed: Invoice = {
        ...existing,
        clienteNombre: client.nombre,
        clienteNit: client.documentoNit.trim(),
        clienteDireccion:
          order.modalidadEntrega === 'Envío a domicilio'
            ? order.direccionEntrega
            : client.direccion.trim(),
        clienteTelefono: order.telefonoEntrega || client.telefono,
        items: order.items,
        subtotal: order.subtotal,
        tasaIva: order.tasaIva,
        iva: order.iva,
        total: order.total,
        estadoPago: pagoStatus,
      };
      return { ok: true, data: refreshed };
    }

    const num = nextSequentialCode(
      'FAC',
      state.invoices.map((i) => i.numeroFactura),
      90,
      4
    );
    const inv: Invoice = {
      id: generateId('fac'),
      numeroFactura: num,
      pedidoId: order.id,
      pedidoCodigo: order.codigo,
      clienteId: order.clienteId,
      clienteNombre: client.nombre,
      clienteNit: client.documentoNit.trim(),
      clienteDireccion:
        order.modalidadEntrega === 'Envío a domicilio'
          ? order.direccionEntrega
          : client.direccion.trim(),
      clienteTelefono: order.telefonoEntrega || client.telefono,
      fechaEmision: new Date().toISOString(),
      items: order.items,
      subtotal: order.subtotal,
      tasaIva: order.tasaIva,
      iva: order.iva,
      total: order.total,
      estadoPago: pagoStatus,
    };

    setState((prev) => ({ ...prev, invoices: [inv, ...prev.invoices] }));
    notify('success', `Factura ${inv.numeroFactura} generada y descargada.`);
    return { ok: true, data: inv };
  };

  // 8. CONFIG & BACKUP
  const updateConfig: NitoplastContextValue['updateConfig'] = (partial) => {
    if (
      partial.umbralEnvioDomicilio !== undefined &&
      (!Number.isFinite(partial.umbralEnvioDomicilio) || partial.umbralEnvioDomicilio < 0)
    ) {
      return {
        ok: false,
        error: 'El umbral económico para envío a domicilio debe ser un valor válido en COP.',
      };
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
    notify('success', 'Datos de prueba consistentes de NITOPLAST S.A.S. cargados.');
  };

  const clearAllData = () => {
    const empty = createEmptyData();
    setState((prev) => ({
      ...empty,
      config: prev.config,
    }));
    notify('info', 'Todos los registros han sido vaciados.');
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
        return {
          ok: false,
          error: 'El archivo JSON no corresponde a un respaldo válido de NITOPLAST.',
        };
      }
      setState(normalizeLoadedState(parsed));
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
        updateOrder,
        cancelOrder,
        generateProductionForOrder,
        createProductionOrder,
        startProductionOrder,
        finishProductionOrder,
        cancelProductionOrder,
        toggleAdditionalOperators,
        dispatchDelivery,
        confirmDelivery,
        registerPayment,
        generateInvoice,
        updateConfig,
        restoreSeedData,
        clearAllData,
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
