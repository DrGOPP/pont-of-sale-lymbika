import { authFetch } from "@/lib/auth";
import { enParalelo } from "@/lib/en-paralelo";
import type { ProductType } from "@/types/product";

/**
 * Lo que necesitan los desplegables y la compra al pintar y al elegir un producto. `impuesto` lo
 * necesita la compra: sin el campo, el renglón arrancaba en "sin IVA" y así dejaba al producto.
 * Sin `populate`: nadie de aquí pinta imagen.
 */
export const CAMPOS_PRODUCTO_COMPRA = [
  "documentId",
  "productName",
  "sal",
  "sku",
  "barCode",
  "price",
  "priceMember",
  "stock_central",
  "impuesto",
];

/** Tope de valores por petición, para que la URL no se pase de largo con facturas grandes. */
const POR_PETICION = 40;

/** Productos cuyo `campo` es exactamente alguno de los valores. */
export async function fetchProductosPor(
  campo: "documentId" | "barCode",
  valores: string[]
): Promise<ProductType[]> {
  const unicos = [...new Set(valores)];
  const productos: ProductType[] = [];
  for (let i = 0; i < unicos.length; i += POR_PETICION) {
    const params = CAMPOS_PRODUCTO_COMPRA.map((f, j) => `fields[${j}]=${f}`);
    unicos.slice(i, i + POR_PETICION).forEach((v, j) => params.push(`filters[${campo}][$in][${j}]=${encodeURIComponent(v)}`));
    params.push("pagination[pageSize]=100");
    const res = await authFetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/api/products?${params.join("&")}`);
    if (!res.ok) throw new Error(`Error ${res.status} al buscar productos`);
    const json = await res.json();
    productos.push(...((json.data ?? []) as ProductType[]));
  }
  return productos;
}

/**
 * Todos los productos cuyo nombre contiene alguno de los términos. Trae todas las páginas: con la
 * lista cortada, un producto podría parecer el único que coincide sin serlo.
 */
export async function fetchProductosPorNombre(terminos: string[]): Promise<ProductType[]> {
  const unicos = [...new Set(terminos)];
  const grupos = Array.from({ length: Math.ceil(unicos.length / 10) }, (_, i) => unicos.slice(i * 10, i * 10 + 10));
  const productos = new Map<string, ProductType>();
  await enParalelo(grupos, 3, async (grupo) => {
    for (let page = 1, paginas = 1; page <= paginas; page++) {
      const params = CAMPOS_PRODUCTO_COMPRA.map((f, j) => `fields[${j}]=${f}`);
      grupo.forEach((t, j) => params.push(`filters[$or][${j}][productName][$containsi]=${encodeURIComponent(t)}`));
      params.push("sort=id:asc", "pagination[pageSize]=100", `pagination[page]=${page}`);
      const res = await authFetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/api/products?${params.join("&")}`);
      if (!res.ok) throw new Error(`Error ${res.status} al buscar productos`);
      const json = await res.json();
      for (const p of (json.data ?? []) as ProductType[]) productos.set(p.documentId, p);
      paginas = json.meta?.pagination?.pageCount ?? 1;
    }
  });
  return [...productos.values()];
}
