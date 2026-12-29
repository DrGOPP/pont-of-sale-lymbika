import { PharmacyType } from "./pharmacy";

export interface VentaItem {
  type: "product" | "service";
  product?: string | null; // product documentId
  service_rate?: string | null; // service-rate documentId
  productName: string;
  quantity: number;
  unitPrice: number;
  totalLine: number;
  /**
   * Costo del producto al momento de cobrar. Snapshot, y por eso existe: el catálogo solo
   * guarda el costo de la última compra, así que leerlo al exportar reescribía el costo de
   * todas las ventas pasadas del producto.
   *
   * Congela lo que el catálogo decía ese día, no lo que costó la pieza concreta: dos líneas
   * de lotes distintos del mismo producto guardan el mismo costo.
   */
  unitCost?: number | null; // snapshot
  /**
   * Tasa que se cobró en la línea, incluida la corrección del chip del cajero. Es el código
   * (`iva8`, `exento`), no el monto: el monto se deriva en el reporte.
   */
  tax?: string | null; // snapshot
  lotDocumentId?: string | null; // documentId del lote del que sale la línea [D1]
  lotNumber?: string | null; // snapshot
  expirationDate?: string | null; // snapshot
  /**
   * La línea se cobró con un precio tecleado a mano en el carrito (casilla editarPrecio).
   * `precioLista` es lo que se habría cobrado sin la edición, con IVA y la tarifa del carrito,
   * en las mismas unidades que `unitPrice`: la diferencia por pieza es el descuento manual.
   * Ambos null en líneas sin editar y en ventas anteriores al campo.
   */
  precioManual?: boolean | null;
  precioLista?: number | null;
}

/**
 * Porción de una línea surtida de un lote, tal como la movió el servidor. `lotDocumentId: null`
 * = sin lote. En una venta es de dónde salió; en una devolución, a dónde regresó.
 */
export interface DispensedLot {
  lotDocumentId: string | null;
  lotNumber: string | null;
  expirationDate: string | null;
  quantity: number;
  /** Solo en devoluciones: lote del que salió la pieza al venderse. */
  fromLotDocumentId?: string | null;
  /** Solo en ventas: costo del lote por pieza, sin IVA. `null` = el lote no lo tiene. */
  unitCost?: number | null;
}

export interface VentaItemType {
  id: number;
  type: "product" | "service";
  productName: string;
  quantity: number;
  unitPrice: number;
  totalLine: number;
  /** Costo al momento de cobrar. Ausente en ventas previas al campo: ahí hay que caer al catálogo. */
  unitCost?: number | null;
  /**
   * Código de la tasa cobrada en la línea, no el monto. Sin tipar a `ImpuestoLinea` a
   * propósito: es dato crudo de la API, igual que `ProductType.impuesto`, y se valida en
   * `taxRate`.
   */
  tax?: string | null;
  lotDocumentId?: string | null;
  lotNumber?: string | null;
  expirationDate?: string | null;
  /**
   * La línea se cobró con un precio tecleado a mano en el carrito (casilla editarPrecio).
   * `precioLista` es lo que se habría cobrado sin la edición, con IVA y la tarifa del carrito,
   * en las mismas unidades que `unitPrice`: la diferencia por pieza es el descuento manual.
   * Ambos null en líneas sin editar y en ventas anteriores al campo.
   */
  precioManual?: boolean | null;
  precioLista?: number | null;
  /**
   * Lotes de los que salió de verdad la línea; lo escribe /pos-stock/sale al descontar. `null`
   * en ventas anteriores al campo o con el descuento aún en la cola: ahí solo se sabe el lote
   * que eligió el cajero (`lotNumber`). Usar `lineLots` en vez de leerlo directo.
   */
  dispensedLots?: DispensedLot[] | null;
  product: {
    id: number;
    documentId: string;
    productName: string;
  } | null;
  service_rate: {
    id: number;
    documentId: string;
  } | null;
}

/** Línea con precio abajo del costo, por pieza y sin IVA. La calcula el backend. */
export interface LineaBajoCosto {
  producto: string;
  cantidad: number;
  precio: number;
  costo: number;
}

/** Lo que teclea el encargado. Solo viaja en la petición de la venta; nunca se guarda. */
export interface AutorizacionCosto {
  identifier: string;
  password: string;
  motivo: string;
  /** Lo que vio al autorizar. Si al registrar ya no coincide, el backend lo vuelve a pedir. */
  lineas?: LineaBajoCosto[];
}

export type MetodoPago = "efectivo" | "tarjeta" | "mixto" | "transfe";

export interface VentaType {
  id: number;
  documentId: string;
  fecha: string;
  subtotal: number;
  iva: number;
  total: number;
  metodoPago: MetodoPago;
  /** Base cubierta con tarjeta, sin recargo. */
  montoTarjeta?: number;
  montoTransferencia?: number;
  /** Recargo de tarjeta (membresía o tarifa extra) cobrado en la terminal. Ausente en ventas previas al campo. */
  recargoTarjeta?: number;
  recibido: number;
  cambio: number;
  recibidoUSD: number;
  tipoCambioUsado: number;
  estado: "completada" | "cancelada";
  operador: string;
  nota?: string;
  esMembresia?: boolean;
  esProveedor?: boolean;
  /** Management fee cobrado. `total` ya lo incluye. Ausente en ventas previas al campo. */
  managementFee?: number;
  /** Historial: tarifa fija "Precio por tipo", anterior a las tarifas extra. Ya no se escribe. */
  esPrecioPorTipo?: boolean;
  /** Historial: aumento de "Precio por tipo". Ya no se escribe. */
  aumentoPorTipo?: number | null;
  /** Tarifa extra con la que se cobró, congelada al cobrar. */
  tarifaNombre?: string | null;
  /** Aumento de la tarifa extra cobrado; `total` ya lo incluye. */
  aumentoTarifa?: number | string | null;
  /** Quién autorizó vender abajo del costo y por qué. Lo escribe solo el backend. */
  autorizacionCosto?: { usuario: string; motivo: string; fecha: string; lineas: LineaBajoCosto[] } | null;
  venta: VentaItemType[];
  pharmacies?: PharmacyType[] | null;
}

export interface VentaPayload {
  fecha: string;
  subtotal: number;
  iva: number;
  total: number;
  metodoPago: MetodoPago;
  /** Base cubierta con tarjeta, sin recargo. */
  montoTarjeta?: number;
  montoTransferencia?: number;
  /** Recargo de tarjeta (membresía o tarifa extra) cobrado en la terminal. `total` ya lo incluye. */
  recargoTarjeta?: number;
  recibido: number;
  cambio: number;
  recibidoUSD: number;
  tipoCambioUsado: number;
  estado: "completada" | "cancelada";
  operador: string;
  nota?: string;
  esMembresia?: boolean;
  esProveedor?: boolean;
  /** Management fee cobrado. `total` ya lo incluye. */
  managementFee?: number;
  /** Tarifa extra con la que se cobra (su nombre en Strapi). */
  tarifaNombre?: string;
  /** Aumento de la tarifa extra cobrado. `total` ya lo incluye. */
  aumentoTarifa?: number;
  venta: VentaItem[];
  pharmacies?: string;
}