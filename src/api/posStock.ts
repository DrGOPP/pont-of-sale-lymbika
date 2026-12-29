import { authFetch, ForbiddenError } from "@/lib/auth";
import type { DispensedLot } from "@/types/venta";

/**
 * Cliente de /api/pos-stock: todas las escrituras de stock pasan por aquí.
 *
 * El backend corre cada operación en una transacción con las filas bloqueadas y la hace
 * idempotente (reintentar la misma venta, compra o devolución no descuenta dos veces). El
 * POS ya no calcula valores absolutos: manda el documento o el delta, y aplica los `levels`
 * que devuelve el servidor.
 *
 * Una ubicación es el documentId de una farmacia, o `null` para la bodega central.
 * `product.stock_central` es el total de todas las ubicaciones; la bodega es total − farmacias.
 */

export type StockLocation = string | null;

export interface StockLevelLot {
  documentId: string;
  lotNumber: string | null;
  expirationDate: string | null;
  currentAmount: number;
  state: "activo" | "agotado" | "vencido";
}

export interface StockLevel {
  productDocumentId: string;
  /** "bodega" o el documentId de la farmacia. */
  location: string;
  stock: number;
  /** Total del producto en todas las ubicaciones (product.stock_central). */
  total: number;
  lots: StockLevelLot[];
}

export interface StockWarning {
  code: "NEGATIVE_STOCK" | "LOTS_INSUFFICIENT" | "LOT_NOT_AT_LOCATION" | "LOT_NOT_DISCARDABLE" | string;
  productDocumentId?: string;
  message: string;
}

export interface StockOpResult<R = unknown> {
  ok: true;
  duplicate: boolean;
  operationId: string;
  result?: R;
  warnings: StockWarning[];
  levels: StockLevel[];
}

export class StockApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  /**
   * 4xx con código de negocio: reintentar no lo arregla. 401 y 403 no cuentan: una sesión
   * vencida o una casilla sin marcar en Strapi se arreglan, y entonces el reintento sí sirve.
   * Antes un 403 quedaba "permanente" y el movimiento ya nunca se aplicaba.
   */
  get isPermanent() {
    return (
      this.status >= 400 &&
      this.status < 500 &&
      ![401, 403, 408, 429].includes(this.status)
    );
  }
}

const base = () => `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/pos-stock`;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await authFetch(`${base()}${path}`, init);
  } catch (err) {
    // authFetch lanza su propio error en los 403; aquí se vuelve un mensaje que dice qué falta.
    if (err instanceof ForbiddenError) {
      const action = path.split("?")[0].replace(/^\//, "");
      throw new StockApiError(
        403,
        "FORBIDDEN",
        `Sin permiso para "${action}". En Strapi: Settings → Users & Permissions → Roles → (rol del usuario: Cajero u Operador) → Pos-stock, habilita esa acción.`
      );
    }
    throw new StockApiError(0, "NETWORK", "No se pudo conectar con el servidor. Revisa la conexión o que el backend esté arriba.");
  }
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const err = json?.error;
    throw new StockApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? `Error de stock (${res.status})`,
      err?.details
    );
  }
  return res.json() as Promise<T>;
}

const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: "POST", body: JSON.stringify(body) });

/** Llave de idempotencia para operaciones que no tienen documento propio (traspaso, ajuste, merma). */
export function newIdemKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const postStockSale = (ventaDocumentId: string) =>
  post<StockOpResult>("/sale", { ventaDocumentId });

// ── Venta bajo costo ────────────────────────────────────────────────────────────────────────
// El servidor compara el precio sin IVA de cada línea con el costo del lote que va a salir (o
// el último costo). Solo lectura; el descuento sigue siendo `/sale`.

export type EstadoCosto = "ok" | "bajo-costo" | "sin-costo" | "costo-dudoso";

export interface LineaParaRevisar {
  productDocumentId: string;
  quantity: number;
  /** Precio final por pieza, con IVA (el mismo que se cobra). */
  unitPrice: number;
  tax: string;
  lotDocumentId?: string | null;
}

export interface LineaRevisada {
  idx: number;
  productDocumentId: string;
  productName: string | null;
  estado: EstadoCosto;
  precioSinIva: number;
  costo: number | null;
  minimoSinIva: number | null;
  minimoConIva: number | null;
  origenCosto: "lote" | "ultima-compra" | "lote-y-ultima-compra" | null;
}

export interface RevisionCostos {
  lineas: LineaRevisada[];
  requiereAutorizacion: boolean;
}

export const revisarCostos = (pharmacy: string | null, lines: LineaParaRevisar[]) =>
  post<RevisionCostos>("/revisar-costos", { pharmacy, lines });

/**
 * Pide la autorización del encargado. La clave viaja solo en esta llamada (HTTPS) y no se
 * guarda en ningún lado; el servidor devuelve una autorización firmada que va en la venta.
 */
export const autorizarBajoCosto = (input: {
  identifier: string;
  password: string;
  motivo: string;
  pharmacy: string | null;
  lines: LineaParaRevisar[];
}) => post<{ token: string | null; autorizoNombre?: string; lineas: LineaRevisada[] }>("/autorizar-bajo-costo", input);

/**
 * Reparto por lote de cada línea de la venta (por posición; `null` en servicios). Solo viene en
 * la primera aplicación: un reintento duplicado no trae `result`. `runOrQueue` tipa el resultado
 * como `unknown` porque comparte runner con compras y devoluciones, de ahí la validación.
 */
export function saleDispensed(op: StockOpResult | null): (DispensedLot[] | null)[] | null {
  const result = op?.result;
  if (typeof result !== "object" || result === null || !("dispensed" in result)) return null;
  return Array.isArray(result.dispensed) ? result.dispensed : null;
}

export const postStockReturn = (devolucionDocumentId: string) =>
  post<StockOpResult>("/return", { devolucionDocumentId });

export const postStockPurchase = (compraDocumentId: string) =>
  post<StockOpResult<{ products: number; lotsCreated: number }>>("/purchase", { compraDocumentId });

export interface TransferLine {
  productDocumentId: string;
  quantity: number;
  lotDocumentId?: string | null;
}

export const postStockTransfer = (input: {
  from: StockLocation;
  to: StockLocation;
  lines: TransferLine[];
  notes?: string;
  idemKey: string;
}) =>
  post<StockOpResult<{ batchId: string; records: number }>>("/transfer", {
    ...input,
    from: input.from ?? "bodega",
    to: input.to ?? "bodega",
  });

export const postStockAdjust = (input: {
  productDocumentId: string;
  location: StockLocation;
  mode: "set" | "delta";
  value: number;
  reason?: string;
  lotDocumentId?: string | null;
  /** Solo con lote: false = corrige solo el lote (cuadrar), sin tocar el stock ni el total. */
  affectStock?: boolean;
  idemKey: string;
}) => post<StockOpResult>("/adjust", { ...input, location: input.location ?? "bodega" });

/**
 * Conteo físico ("Cuadrar"): cada lote queda con lo contado y el stock de la ubicación queda en
 * la suma de sus lotes más lo contado sin lote. Stock y lotes coinciden siempre después.
 */
export const postStockCount = (input: {
  productDocumentId: string;
  location: StockLocation;
  lots: { lotDocumentId: string; amount: number }[];
  unlotted: number;
  reason?: string;
  idemKey: string;
}) =>
  post<StockOpResult<{ stock: number; previous: number; inLots: number; unlotted: number }>>("/count", {
    ...input,
    location: input.location ?? "bodega",
  });

export const postDiscardLots = (input: {
  lotDocumentIds: string[];
  reason: "expired" | "damaged" | "theft" | "other";
  idemKey: string;
}) => post<StockOpResult<{ discardedLots: number; failed: string[] }>>("/discard-lot", input);

/** Qué haría "Pasar toda la bodega" (dryRun) o lo que falta después de una tanda. */
export interface MoveAllPreview {
  pharmacy: { documentId: string; nombre: string };
  /** Productos con stock o lotes en la bodega. */
  products: number;
  units: number;
  lots: number;
  /** Unidades que la farmacia ya vendió sin lote (su negativo): se descuentan de los lotes movidos. */
  soldUnlotted: number;
  /** Productos con bodega negativa: no se mueve su stock (solo sus lotes). */
  negativeBodega: number;
  negativeSamples: { productDocumentId: string; productName: string; bodega: number }[];
}

export const previewMoveAll = (to: string) => post<MoveAllPreview>("/move-all", { to, dryRun: true });

/** Una tanda de "Pasar toda la bodega". Repetir con otra llave mientras `remaining > 0`. */
export const postMoveAll = (to: string, idemKey: string, limit = 50) =>
  post<
    StockOpResult<{ products: number; units: number; lotsMoved: number; soldApplied: number }> & { remaining: number }
  >("/move-all", { to, idemKey, limit });

export interface LocationLevelItem {
  productDocumentId: string;
  productName: string;
  stock: number;
  minStock: number | null;
  lotsSum: number;
  lotsCount: number;
}

/** Un registro del lote físico (un traspaso parcial lo parte en uno por ubicación). */
export interface LotTraceLocation {
  documentId: string;
  /** "bodega" o el documentId de la farmacia. */
  location: string;
  locationName: string;
  currentAmount: number;
  initialQuantity: number | null;
  discardedQuantity: number | null;
  state: "activo" | "agotado" | "vencido";
  /** Lo que costó cada pieza, sin IVA. Ausente con un backend anterior al campo. */
  unitCost?: number | null;
  /** Proveedor de la compra con la que entró el lote. */
  supplierName?: string | null;
}

export interface LotTraceSale {
  ventaDocumentId: string;
  folio: number | null;
  fecha: string | null;
  estado: "completada" | "cancelada" | null;
  operador: string | null;
  pharmacyName: string | null;
  /** Piezas de este lote en la venta. */
  quantity: number;
  /** Piezas de esa venta que regresaron a este lote por devolución. */
  returned: number;
  /** false = venta anterior a la bitácora: solo se sabe el lote que eligió el cajero. */
  exact: boolean;
}

export interface LotTraceMovement {
  opKey: string;
  kind: "sale" | "return" | "purchase" | "transfer" | "adjust" | "discard" | "migration" | string;
  refType: string | null;
  refDocumentId: string | null;
  notes: string | null;
  fecha: string;
  moves: { lotDocumentId: string; location: string; locationName: string; delta: number }[];
  /** Σ de los movimientos sobre este lote. Un traspaso entre registros del mismo lote da 0. */
  delta: number;
  /** Folio de la venta, la compra o la devolución. */
  folio: number | null;
  /** Proveedor en las compras; "de la venta #…" en las devoluciones. */
  refLabel: string | null;
}

export interface LotTrace {
  lot: {
    documentId: string;
    lotNumber: string | null;
    expirationDate: string | null;
    product: { documentId: string; productName: string } | null;
  };
  locations: LotTraceLocation[];
  /** Más reciente primero. */
  sales: LotTraceSale[];
  /** Más reciente primero. */
  movements: LotTraceMovement[];
}

/**
 * Historia de un lote físico (mismo producto y número): existencia por ubicación, ventas en que
 * salió y movimientos de la bitácora. Exacto desde el 28-sep-2026.
 */
export const getLotTrace = (lotDocumentId: string) =>
  call<LotTrace>(`/lot-trace?lot=${encodeURIComponent(lotDocumentId)}`);

export const getStockLevels = (location: StockLocation) =>
  call<{ location: string; minStockDefault: number; items: LocationLevelItem[] }>(
    `/levels?pharmacy=${encodeURIComponent(location ?? "bodega")}`
  );

