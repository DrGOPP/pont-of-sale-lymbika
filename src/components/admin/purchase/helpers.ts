import { productImpuesto, type ImpuestoProducto } from "@/lib/pricing";
import type { ProductType } from "@/types/product";
import { LocalPurchaseItem, LoteRow, OpcionPrecioCatalogo } from "./types";

/** Tasa decimal del IVA de la compra. */
export function ivaTasa(iva?: "iva8" | "iva16" | "exento"): number {
  if (iva === "iva8") return 0.08;
  if (iva === "iva16") return 0.16;
  return 0;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/**
 * Importe de un renglon con IVA, **cerrado en centavos por renglon**.
 *
 * Es como factura el proveedor: el CFDI redondea el importe y el impuesto de cada
 * concepto a dos decimales y luego suma. Arrastrar los decimales y redondear solo al
 * final descuadra contra la factura — en la compra #00331 daba 1,360.7472 contra los
 * 1,360.76 de NADRO, porque los tres conceptos gravados perdian medio centavo cada uno.
 */
export function loteTotalLine(lote: LoteRow, iva?: LocalPurchaseItem["iva"]): number {
  const importe = centavos((lote.cantidad || 0) * (lote.costoUnitario || 0));
  const impuesto = centavos(importe * ivaTasa(iva));
  return centavos(importe + impuesto);
}

// Cantidad total del producto = Σ cantidades de sus lotes.
export function itemQuantity(item: LocalPurchaseItem): number {
  return item.lotes.reduce((sum, l) => sum + (l.cantidad || 0), 0);
}

// Importe del producto: cada renglon aporta su cantidad por SU costo. Multiplicar la
// cantidad total por un costo unico perdia los centavos cuando el proveedor factura el
// mismo articulo a precios distintos.
export function itemTotalLine(item: LocalPurchaseItem): number {
  return centavos(item.lotes.reduce((sum, l) => sum + loteTotalLine(l, item.iva), 0));
}

/** El mas alto de los renglones: no subvalua el margen cuando la compra trae precios mixtos. */
export function itemCostoMasAlto(item: LocalPurchaseItem): number {
  return item.lotes.reduce((max, l) => Math.max(max, l.costoUnitario || 0), 0);
}

/** Nombre en pantalla de `priceMember`: "precio de catálogo" se confundía con el de mostrador. */
export const ETIQUETA_PRECIO_CATALOGO = "Precio Miembro/Proveedor s/IVA";

/**
 * Opción de precio de catálogo si el operador no elige. `priceMember` es también el precio de
 * membresía: si la compra salió más cara hay que subirlo para no vender abajo del costo, pero
 * si salió más barata no se le baja al cliente sin que alguien lo decida.
 */
export function opcionSugerida(item: LocalPurchaseItem): OpcionPrecioCatalogo {
  const actual = item.precioCatalogoActual ?? 0;
  return actual <= 0 || itemCostoMasAlto(item) > actual ? "compra" : "actual";
}

export function opcionPrecio(item: LocalPurchaseItem): OpcionPrecioCatalogo {
  return item.opcionPrecio ?? opcionSugerida(item);
}

/** Precio con el que quedará el producto en el catálogo; 0 = sin precio (no se escribe). */
export function itemCostoParaCatalogo(item: LocalPurchaseItem): number {
  switch (opcionPrecio(item)) {
    case "actual":
      return item.precioCatalogoActual ?? 0;
    case "otro":
      return item.costoCatalogo ?? 0;
    default:
      return itemCostoMasAlto(item);
  }
}

/** La compra va a mover el precio de catálogo del producto. */
export function cambiaPrecioCatalogo(item: LocalPurchaseItem): boolean {
  const nuevo = itemCostoParaCatalogo(item);
  return nuevo > 0 && nuevo !== item.precioCatalogoActual;
}

/** Eligió "Otro" y lo dejó vacío: no se sabe qué precio quiere, así que no se deja avanzar. */
export function faltaOtroPrecio(item: LocalPurchaseItem): boolean {
  return opcionPrecio(item) === "otro" && !(item.costoCatalogo && item.costoCatalogo > 0);
}

/** Precio de mostrador con el que queda el producto: el corregido aquí o el del catálogo. */
export function precioMostradorFinal(item: LocalPurchaseItem): number {
  return item.precioVentaNuevo ?? item.precioVenta ?? 0;
}

const abajoDelCosto = (precio: number, item: LocalPurchaseItem) => precio < itemCostoMasAlto(item) - 0.001;

/** El costo de esta compra supera el precio de mostrador que hay hoy en el catálogo. */
export function costoSuperaMostrador(item: LocalPurchaseItem): boolean {
  return abajoDelCosto(item.precioVenta ?? 0, item);
}

/** Con el precio final se vendería abajo del costo. */
export function quedaAbajoDelCosto(item: LocalPurchaseItem): boolean {
  return abajoDelCosto(precioMostradorFinal(item), item);
}

/** Quedaría abajo del costo y nadie dijo por qué: no se deja avanzar. */
export function faltaResolverMostrador(item: LocalPurchaseItem): boolean {
  return quedaAbajoDelCosto(item) && (item.motivoBajoPrecio ?? "").trim().length < 5;
}

/** Precio de mostrador por escribir en el catálogo; `undefined` = no cambia. */
export function nuevoPrecioMostrador(item: LocalPurchaseItem): number | undefined {
  // Si el costo se corrigió después de teclear el precio, el campo ya no se ve: no se escribe.
  if (!costoSuperaMostrador(item)) return undefined;
  const nuevo = item.precioVentaNuevo;
  return nuevo && nuevo > 0 && nuevo !== item.precioVenta ? nuevo : undefined;
}

/**
 * Pone en los renglones el último costo de ese proveedor (o el del catálogo si nunca se le ha
 * comprado), sin tocar los que el operador ya tecleó.
 */
export function conCostoInicial(item: LocalPurchaseItem, proveedorDocId: string): LocalPurchaseItem {
  const costo =
    item.costosProveedor?.find((c) => c.proveedorDocId === proveedorDocId)?.costo ??
    item.precioCatalogoActual ??
    0;
  return {
    ...item,
    lotes: item.lotes.map((l) => (l.costoManual ? l : { ...l, costoUnitario: costo })),
  };
}

export function comprasTotal(items: LocalPurchaseItem[]): number {
  return centavos(items.reduce((sum, i) => sum + itemTotalLine(i), 0));
}

/**
 * Tasa que se escribe en `product.impuesto` al registrar la compra. El vocabulario no es el
 * mismo en los dos lados: la compra usa `exento` y el enum del producto en Strapi solo
 * acepta iva0/iva8/iva16, así que `exento` entra como `iva0` — el mismo default que aplica
 * `productImpuesto` cuando el campo viene vacío.
 */
export function ivaToImpuestoProducto(iva: LocalPurchaseItem["iva"]): ImpuestoProducto {
  return iva === "exento" ? "iva0" : iva;
}

/**
 * Tasa con la que se precarga un renglón de compra: la que el producto ya tiene.
 *
 * Es el inverso de `ivaToImpuestoProducto`. Importa porque al confirmar, la compra
 * **sobrescribe** el `impuesto` del producto con lo que tenga el renglón: si el valor
 * inicial fuera "exento", toda compra registrada sin tocar el chip pondría la tasa en cero
 * y borraría la captura previa.
 */
export function ivaDesdeProducto(product: ProductType): LocalPurchaseItem["iva"] {
  const actual = productImpuesto(product);
  return actual === "iva0" ? "exento" : actual;
}

/** La compra va a cambiar la tasa de IVA del producto en el catálogo. */
export function cambiaImpuesto(item: LocalPurchaseItem): boolean {
  return !item.ivaDeFactura && ivaToImpuestoProducto(item.iva) !== item.impuestoActual;
}

/**
 * Lo que hay que escribir en el producto al confirmar; `null` = nada. Cada guardado de producto
 * tarda varios segundos en Strapi (guarda y vuelve a publicar), así que los que no cambian se omiten.
 */
export function cambiosDeProducto(
  item: LocalPurchaseItem
): { price?: number; priceMember?: number; impuesto?: ImpuestoProducto } | null {
  const mostrador = nuevoPrecioMostrador(item);
  const cambios = {
    ...(mostrador !== undefined ? { price: mostrador } : {}),
    ...(cambiaPrecioCatalogo(item) ? { priceMember: itemCostoParaCatalogo(item) } : {}),
    ...(cambiaImpuesto(item) ? { impuesto: ivaToImpuestoProducto(item.iva) } : {}),
  };
  return Object.keys(cambios).length > 0 ? cambios : null;
}

/**
 * Lo capturado menos el total de la factura; `null` si cuadra. El costo por pieza se guarda en
 * centavos, así que se tolera medio centavo por pieza.
 */
export function diferenciaConFactura(items: LocalPurchaseItem[], totalFactura: number): number | null {
  const piezas = items.reduce((sum, i) => sum + itemQuantity(i), 0);
  const diferencia = centavos(comprasTotal(items) - totalFactura);
  return Math.abs(diferencia) <= Math.max(0.05, piezas * 0.006) ? null : diferencia;
}
