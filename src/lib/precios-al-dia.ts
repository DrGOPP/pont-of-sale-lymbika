import type { CartItem, ProductType } from "@/types/product";

/**
 * Precios al día en una caja que se queda abierta todo el día.
 *
 * El catálogo se baja al abrir el POS. Registrar una compra cambia `priceMember` e `impuesto`
 * del producto, y una caja ya abierta seguía cobrando con el costo anterior, a
 * veces por debajo de lo que acababa de costar.
 *
 * Todo se compara por `documentId`: Strapi le da un `id` numérico nuevo al producto cada vez
 * que se guarda, así que buscar por `id` falla justo en los que cambiaron.
 */
export type PrecioActual = Pick<ProductType, "documentId" | "price" | "priceMember" | "impuesto" | "drug_type" | "updatedAt"> & {
  category?: ProductType["category"] | null;
};

/** Margen al pedir cambios: un guardado lento puede aparecer después con una hora anterior. */
const TRASLAPE_MS = 2 * 60 * 1000;

function conPrecio(p: ProductType, n: PrecioActual): ProductType {
  if (
    p.price === n.price &&
    p.priceMember === n.priceMember &&
    p.impuesto === n.impuesto &&
    p.drug_type === n.drug_type &&
    p.category?.slug === n.category?.slug
  ) {
    return p;
  }
  // Se conserva el `id` que ya usa la pantalla: es parte de la llave de la línea del carrito.
  return {
    ...p,
    price: n.price,
    priceMember: n.priceMember,
    impuesto: n.impuesto,
    drug_type: n.drug_type,
    category: n.category ?? p.category,
  };
}

const porDocumento = (precios: PrecioActual[]) => new Map(precios.map((n) => [n.documentId, n]));

/** Devuelve el mismo arreglo si nada cambió, para no volver a pintar el catálogo. */
export function aplicarPrecios(products: ProductType[], precios: PrecioActual[]): ProductType[] {
  const nuevos = porDocumento(precios);
  let cambio = false;
  const next = products.map((p) => {
    const n = nuevos.get(p.documentId);
    const r = n ? conPrecio(p, n) : p;
    if (r !== p) cambio = true;
    return r;
  });
  return cambio ? next : products;
}

/** Lo mismo en las líneas de un carrito. Cantidad, lote y precio tecleado a mano no se tocan. */
export function aplicarPreciosACarrito(items: CartItem[], precios: PrecioActual[]): CartItem[] {
  const nuevos = porDocumento(precios);
  let cambio = false;
  const next = items.map((item) => {
    if (item.type !== "product") return item;
    const n = nuevos.get(item.product.documentId);
    const product = n ? conPrecio(item.product, n) : item.product;
    if (product === item.product) return item;
    cambio = true;
    return { ...item, product };
  });
  return cambio ? next : items;
}

/** Desde cuándo pedir cambios: la última modificación conocida, menos el traslape. */
export function desdeCuando(filas: { updatedAt?: string }[]): string | null {
  const ultima = filas.reduce((max, f) => (f.updatedAt && f.updatedAt > max ? f.updatedAt : max), "");
  return ultima ? new Date(new Date(ultima).getTime() - TRASLAPE_MS).toISOString() : null;
}
