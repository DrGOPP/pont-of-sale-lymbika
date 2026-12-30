import { authFetch } from "@/lib/auth";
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
