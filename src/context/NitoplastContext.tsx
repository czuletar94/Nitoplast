import React, { createContext, useContext, useEffect, useState } from 'react';
import { createEmptyData, createSeedData, OPERATORS_LIST } from '../data/seedData';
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
  cancelOrder: (orderId: string) => ActionResult;
  generateProductionForOrder: (orderId: string) => ActionResult<ProductionOrder[]>;

  // Production & Mandatory Quality Control
  createProductionOrder: (input: {
    productoId: string;
    cantidadSolicitada: number;
    operarioAsignado: string;
    prioridad: 'Alta' | 'Normal';
    pedidoId?: string;
    observaciones?: string;
  }) => ActionResult<ProductionOrder>;
  startProductionOrder: (opId: string) => ActionResult;
  finishProductionToQualityCheck: (opId: string) => ActionResult;
  approveQualityControl: (
    opId: string,
    approvedUnits: number,
    defectiveUnits: number,
    observaciones?: string
  ) => ActionResult;
  cancelProductionOrder: (opId: string) => ActionResult;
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

function loadInitialState(): NitoplastState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NitoplastState;
      if (parsed && Array.isArray(parsed.clients) && Array.isArray(parsed.products) && parsed.config) {
        return {
          ...parsed,
          products: parsed.products.map((p: Product & { calibreMaterial?: string }) => ({
            ...p,
            calibre: p.calibre ?? p.calibreMaterial ?? 'Calibre 2.0',
          })),
        };
      }
    }
  } catch {
    // Fallback to empty initial state
  }
  return createEmptyData();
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

export function isActiveProductionStatus(status: ProductionOrder['estado']): boolean {
  return (
    status === 'Pendiente' ||
    status === 'En Producción' ||
    status === 'Pendiente Control de Calidad'
  );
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
              : 'Pendiente de despacho',
          fechaProgramada: addDaysIso(1),
          observaciones: `Listo para entrega tras cobertura de inventario.`,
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
    const calibre = data.calibre.trim();
    const color = data.color.trim();

    if (!codigo || !nombre || !tamano || !calibre || !color) {
      return { ok: false, error: 'Complete código, nombre, tamaño, calibre y color.' };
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
        normalizeText(p.calibre) === normalizeText(calibre) &&
        normalizeText(p.color) === normalizeText(color)
      ) {
        return {
          ok: false,
          error: `Producto duplicado: ya existe "${p.nombre}" (${p.tamano}, ${p.calibre}, ${p.color}) en el catálogo activo.`,
        };
      }
    }

    const newProduct: Product = {
      ...data,
      id: generateId('prod'),
      codigo,
      nombre,
      tamano,
      calibre,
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
      calibre: (data.calibre ?? existing.calibre).trim(),
      color: (data.color ?? existing.color).trim(),
    };

    if (!merged.codigo || !merged.nombre || !merged.tamano || !merged.calibre || !merged.color) {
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
        normalizeText(p.calibre) === normalizeText(merged.calibre) &&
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
            (op) => op.productoId === sf.product.id && isActiveProductionStatus(op.estado)
          )
          .reduce((sum, op) => sum + op.cantidadSolicitada, 0);
        const days = computeEstimatedDays(sf.missing, sf.product.capacidadDiaria, queuedForProd);
        const opCode = nextSequentialCode(
          'OP',
          [...existingOpCodes, ...createdOPs.map((o) => o.codigo)],
          301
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
          : `Pedido ${orderCode} confirmado con déficit de inventario.`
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
              : 'Pendiente de despacho',
          fechaProgramada: addDaysIso(1),
          observaciones: 'Stock libre suficiente reservado para entrega.',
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

  // 4. PRODUCTION ORDERS & MANDATORY QUALITY CONTROL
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

  const startProductionOrder: NitoplastContextValue['startProductionOrder'] = (opId) => {
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };
    if (op.estado !== 'Pendiente') {
      return { ok: false, error: 'Solo se pueden iniciar órdenes en estado Pendiente.' };
    }

    let updatedMaterials = state.rawMaterials;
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

    setState((prev) => ({
      ...prev,
      rawMaterials: updatedMaterials,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === opId ? { ...o, estado: 'En Producción' } : o
      ),
    }));
    notify('success', `${op.codigo} iniciada (En Producción).`);
    return { ok: true };
  };

  const finishProductionToQualityCheck: NitoplastContextValue['finishProductionToQualityCheck'] = (
    opId
  ) => {
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };
    if (op.estado !== 'En Producción') {
      return {
        ok: false,
        error: 'La orden debe estar "En Producción" para enviarla a Control de Calidad.',
      };
    }

    setState((prev) => ({
      ...prev,
      productionOrders: prev.productionOrders.map((o) =>
        o.id === opId ? { ...o, estado: 'Pendiente Control de Calidad' } : o
      ),
    }));
    notify(
      'info',
      `${op.codigo} finalizada por planta. Pendiente Control de Calidad para ingreso a inventario.`
    );
    return { ok: true };
  };

  const approveQualityControl: NitoplastContextValue['approveQualityControl'] = (
    opId,
    approvedUnits,
    defectiveUnits,
    observaciones
  ) => {
    if (activeRole !== 'Propietaria') {
      return {
        ok: false,
        error: 'Solo la Propietaria puede aprobar el Control de Calidad e ingresar unidades al inventario.',
      };
    }
    const op = state.productionOrders.find((o) => o.id === opId);
    if (!op) return { ok: false, error: 'Orden de producción no encontrada.' };
    if (op.estado !== 'Pendiente Control de Calidad') {
      return {
        ok: false,
        error: 'La orden debe estar en estado "Pendiente Control de Calidad".',
      };
    }

    const approved = Math.max(0, Math.round(approvedUnits || 0));
    const defective = Math.max(0, Math.round(defectiveUnits || 0));

    if (approved === 0 && defective === 0) {
      return {
        ok: false,
        error: 'Debe ingresar las unidades aprobadas y/o defectuosas inspeccionadas.',
      };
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
        nota: `Control de calidad aprobado (${approved} uds buenas ingresadas a stock físico).`,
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
        nota: `Unidades defectuosas separadas en control de calidad para reciclaje.`,
      });
    }

    const updatedProductionOrders = state.productionOrders.map((o) =>
      o.id === opId
        ? {
            ...o,
            unidadesAprobadas: approved,
            unidadesDefectuosas: defective,
            estado: 'Finalizada' as const,
            observaciones: observaciones?.trim() || o.observaciones,
          }
        : o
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
      movements: [...reconciled.movements, ...movementsToAdd, ...prev.movements],
    }));

    if (reconciled.newlyReadyOrderCodes.length > 0) {
      notify(
        'success',
        `Control de calidad aprobado (${op.codigo}). Pedido(s) ${reconciled.newlyReadyOrderCodes.join(', ')} listo(s) para entrega.`
      );
    } else {
      notify(
        'success',
        `Control de calidad confirmado para ${op.codigo}: +${approved} uds a inventario físico${defective > 0 ? `, ${defective} a mermas` : ''}.`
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
    const productsWithAdjustment = state.products.map((p) =>
      p.id === productId ? { ...p, stockFisico: newStock } : p
    );
    const manualMovement: InventoryMovement = {
      id: generateId('mov'),
      fecha: nowIso,
      tipo: 'Ajuste Manual',
      productoId: prod.id,
      productoNombre: prod.nombre,
      cantidad: delta,
      referencia: 'AJUSTE-INV',
      actorRol: activeRole,
      nota: nota.trim() || 'Ajuste directo de inventario físico.',
    };

    const reconciled =
      delta > 0
        ? reconcileWaitingOrders({
            orders: state.orders,
            products: productsWithAdjustment,
            productionOrders: state.productionOrders,
            deliveries: state.deliveries,
            actorRole: activeRole,
          })
        : {
            orders: state.orders,
            products: productsWithAdjustment,
            deliveries: state.deliveries,
            movements: [],
            newlyReadyOrderCodes: [],
          };

    setState((prev) => ({
      ...prev,
      products: reconciled.products,
      orders: reconciled.orders,
      deliveries: reconciled.deliveries,
      movements: [...reconciled.movements, manualMovement, ...prev.movements],
    }));

    if (reconciled.newlyReadyOrderCodes.length > 0) {
      notify(
        'success',
        `Stock ajustado y pedido(s) ${reconciled.newlyReadyOrderCodes.join(', ')} cubierto(s) automáticamente.`
      );
    } else {
      notify('success', `Stock de "${prod.codigo}" ajustado (${delta > 0 ? `+${delta}` : delta}).`);
    }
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
      return {
        ok: false,
        error: 'Seleccione al menos un producto con unidades defectuosas a entregar.',
      };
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
        startProductionOrder,
        finishProductionToQualityCheck,
        approveQualityControl,
        cancelProductionOrder,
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
