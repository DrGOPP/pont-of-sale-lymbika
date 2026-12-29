import type { LineaParaRevisar, LineaRevisada } from "@/api/posStock";
import type { CartItem } from "@/types/product";

/**
 * Venta bajo costo del lado del POS: solo arma lo que se manda al servidor y decide qué
 * mostrar. El cálculo (costo del lote que va a salir contra precio sin IVA) lo hace el servidor.
 */

/** Líneas de producto del carrito con su precio final (con IVA, tarifa o precio manual). */
export function lineasParaRevisar(
  items: CartItem[],
  getPrice: (item: CartItem) => number,
  impuesto: (item: CartItem) => string
): LineaParaRevisar[] {
  return items.flatMap((item) =>
    item.type === "product"
      ? [
          {
            productDocumentId: item.product.documentId,
            quantity: item.quantity,
            unitPrice: Math.round(getPrice(item) * 100) / 100,
            tax: impuesto(item),
            lotDocumentId: item.selectedLot?.documentId ?? null,
          },
        ]
      : []
  );
}

/**
 * Huella de lo que se autorizó: si el carrito cambia (producto, cantidad, precio o lote), la
 * autorización ya no corresponde y se vuelve a revisar.
 */
export function huellaLineas(lineas: LineaParaRevisar[]): string {
  return JSON.stringify(lineas.map((l) => [l.productDocumentId, l.quantity, l.unitPrice, l.tax, l.lotDocumentId ?? null]));
}

export const bajoCosto = (ls: LineaRevisada[]) => ls.filter((l) => l.estado === "bajo-costo");
export const paraRevisar = (ls: LineaRevisada[]) => ls.filter((l) => l.estado === "sin-costo" || l.estado === "costo-dudoso");

/** Mínimo 5 letras o números, igual que el servidor. */
export function motivoValido(m: string): boolean {
  return m.replace(/[^\p{L}\p{N}]/gu, "").length >= 5;
}
