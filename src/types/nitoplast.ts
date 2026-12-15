export type UserRole = 'Propietaria' | 'Operario' | 'Repartidor';

export type ViewId =
  | 'dashboard'
  | 'clients'
  | 'products'
  | 'orders'
  | 'inventory'
  | 'production'
  | 'deliveries'
  | 'billing'
  | 'settings';

export type ClientType = 'Comerciante' | 'Entidad' | 'Persona Natural';

export interface Client {
  id: string;
  nombre: string;
  documentoNit: string;
  telefono: string;
  direccion: string;
  tipoCliente: ClientType;
  observaciones?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductCategory = 'Bolsa Plástica' | 'Rollo Plástico';
export type ProductStatus = 'Activo' | 'Inactivo';

export interface Product {
  id: string;
  codigo: string;
  categoria: ProductCategory;
  nombre: string;
  tamano: string;
  calibreMaterial: string;
  color: string;
  unidadesPorPaquete: number;
  precioUnitario: number;
  capacidadDiaria: number;
  estado: ProductStatus;
  stockFisico: number;
  stockReservado: number;
  stockDefectuoso: number;
  stockMinimo: number;
}

export interface RawMaterial {
  id: string;
  codigo: string;
  nombre: string;
  tipo: 'Pellets' | 'Tinte' | 'Aditivo';
  unidad: 'kg' | 'L';
  stockActual: number;
  stockMinimo: number;
  proveedor: string;
}

export type OrderChannel = 'Presencial' | 'Teléfono / WhatsApp';
export type PaymentCondition = 'Contado' | 'Contra entrega' | 'Abonos';
export type DeliveryModality = 'Envío a domicilio' | 'Recogida en empresa';

export type OrderStatus =
  | 'Confirmado'
  | 'En Producción'
  | 'Listo para Entrega'
  | 'En Despacho'
  | 'Entregado'
  | 'Pago Pendiente'
  | 'Finalizado'
  | 'Cancelado';

export interface OrderItem {
  productoId: string;
  productoCodigo: string;
  productoNombre: string;
  cantidad: number;
  cantidadReservada: number;
  precioUnitario: number;
  subtotal: number;
}

export interface Order {
  id: string;
  codigo: string;
  clienteId: string;
  clienteNombre: string;
  telefonoEntrega: string;
  direccionEntrega: string;
  fechaSolicitud: string;
  canal: OrderChannel;
  condicionPago: PaymentCondition;
  modalidadEntrega: DeliveryModality;
  estado: OrderStatus;
  items: OrderItem[];
  tasaIva: number;
  subtotal: number;
  iva: number;
  total: number;
  totalPagado: number;
  observaciones?: string;
  createdAt: string;
}

export type ProductionStatus =
  | 'Pendiente'
  | 'En Extrusión'
  | 'En Corte y Sellado'
  | 'Control de Calidad'
  | 'Completada'
  | 'Cancelada';

export interface ProductionOrder {
  id: string;
  codigo: string;
  productoId: string;
  productoNombre: string;
  productoCodigo: string;
  pedidoId?: string;
  pedidoCodigo?: string;
  cantidadSolicitada: number;
  unidadesAprobadas: number;
  unidadesDefectuosas: number;
  estado: ProductionStatus;
  operarioAsignado: string;
  operariosAdicionalesSolicitados: boolean;
  prioridad: 'Alta' | 'Normal';
  fechaCreacion: string;
  fechaLimiteEstimada: string;
  pelletsEstimadosKg: number;
  observaciones?: string;
}

export type DeliveryStatus =
  | 'En espera de recogida'
  | 'Pendiente de despacho'
  | 'En proceso de envío'
  | 'Entregado'
  | 'Cancelado';

export interface Delivery {
  id: string;
  codigo: string;
  pedidoId: string;
  pedidoCodigo: string;
  clienteNombre: string;
  modalidad: DeliveryModality;
  direccion: string;
  telefono: string;
  estado: DeliveryStatus;
  conductorAsignado?: string;
  vehiculo?: string;
  fechaProgramada: string;
  fechaHoraEntrega?: string;
  receptorNombre?: string;
  observaciones?: string;
}

export type PaymentMethod =
  | 'Efectivo'
  | 'Transferencia Bancolombia'
  | 'Nequi'
  | 'Consignación'
  | 'Datafono';

export interface Payment {
  id: string;
  codigo: string;
  pedidoId: string;
  pedidoCodigo: string;
  clienteId: string;
  clienteNombre: string;
  fecha: string;
  monto: number;
  metodoPago: PaymentMethod;
  referencia: string;
  observaciones?: string;
}

export interface Invoice {
  id: string;
  numeroFactura: string;
  pedidoId: string;
  pedidoCodigo: string;
  clienteId: string;
  clienteNombre: string;
  clienteNit: string;
  clienteDireccion: string;
  clienteTelefono: string;
  fechaEmision: string;
  items: OrderItem[];
  subtotal: number;
  tasaIva: number;
  iva: number;
  total: number;
  estadoPago: 'Pagada' | 'Pendiente' | 'Parcial';
}

export type MovementType =
  | 'Entrada Producción'
  | 'Reserva Pedido'
  | 'Liberación Reserva'
  | 'Salida Entrega'
  | 'Merma Calidad'
  | 'Devolución Proveedor'
  | 'Ajuste Manual';

export interface InventoryMovement {
  id: string;
  fecha: string;
  tipo: MovementType;
  productoId: string;
  productoNombre: string;
  cantidad: number;
  referencia: string;
  actorRol: UserRole;
  nota?: string;
}

export interface DefectiveReturnBatch {
  id: string;
  codigo: string;
  fecha: string;
  proveedor: string;
  pesoKgEstimado: number;
  detalleProductos: {
    productoId: string;
    productoNombre: string;
    cantidad: number;
  }[];
  totalUnidades: number;
  observaciones?: string;
}

export interface GlobalConfig {
  umbralEnvioDomicilio: number;
  tasaIva: number;
  empresaNombre: string;
  empresaNit: string;
  empresaDireccion: string;
  empresaTelefono: string;
  empresaEmail: string;
}

export interface NitoplastState {
  clients: Client[];
  products: Product[];
  rawMaterials: RawMaterial[];
  orders: Order[];
  productionOrders: ProductionOrder[];
  deliveries: Delivery[];
  payments: Payment[];
  invoices: Invoice[];
  movements: InventoryMovement[];
  defectiveReturns: DefectiveReturnBatch[];
  config: GlobalConfig;
}
