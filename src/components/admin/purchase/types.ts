import type { CostoProveedor } from "@/lib/costos-proveedor";

// Renglón de lote dentro de un producto de la compra. Número y caducidad son opcionales:
// un renglón con solo cantidad (sin número) equivale a "sin lote" (solo suma stock).
//
// El costo vive aquí y no en el producto porque el proveedor factura por renglón: el mismo
// artículo puede llegar en la misma compra a precios distintos (ver la compra #00331).
export interface LoteRow {
  numeroLote: string;
  cantidad: number;
  costoUnitario: number;
  /** Lo tecleó el operador: ya no se reemplaza al cargar los costos ni al cambiar de proveedor. */
  costoManual?: boolean;
  fechaCaducidad?: string; // "YYYY-MM-DD"
}

/**
 * De dónde sale el precio de catálogo (`priceMember`) al confirmar: se queda el actual, toma el
 * costo de esta compra, o el que teclee el operador (`costoCatalogo`).
 */
export type OpcionPrecioCatalogo = "actual" | "compra" | "otro";

// Un producto de la compra agrupa uno o más renglones de lote. El IVA es por producto —es su
// tasa fiscal, no la del lote—; la cantidad y el importe salen de sumar sus renglones.
export interface LocalPurchaseItem {
  productId: number;
  product: string; // product documentId
  productName: string;
  /**
   * Stock del producto al momento de agregarlo, leído del resultado de búsqueda. Solo
   * informativo: el ingreso lo calcula el servidor (/pos-stock/purchase) sobre el valor real.
   */
  stockActual: number;
  iva: "iva8" | "iva16" | "exento";
  /** `priceMember` del producto al agregarlo: lo que se conserva con la opción "actual". */
  precioCatalogoActual: number | null;
  /** Precio de mostrador sin IVA, para mostrar el margen. */
  precioVenta: number | null;
  /** Lo que eligió el operador. `undefined` = la sugerida (`opcionSugerida` en helpers.ts). */
  opcionPrecio?: OpcionPrecioCatalogo;
  /** Precio tecleado a mano; solo cuenta con la opción "otro". */
  costoCatalogo?: number;
  /**
   * Precio de mostrador sin IVA nuevo, tecleado porque el costo de esta compra lo dejó abajo.
   * `undefined` = no se cambia.
   */
  precioMostradorNuevo?: number;
  /** Por qué se deja un precio abajo del costo nuevo (sin él no se confirma). */
  motivoBajoCosto?: string;
  /** Último costo de cada proveedor. `undefined` = cargando, `null` = no se pudo cargar. */
  costosProveedor?: CostoProveedor[] | null;
  lotes: LoteRow[];
}
