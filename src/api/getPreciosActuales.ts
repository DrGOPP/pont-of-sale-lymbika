import { authFetch } from "@/lib/auth";
import type { PrecioActual } from "@/lib/precios-al-dia";

/** Si el servidor tarda más, el cajero no se queda esperando para cobrar. */
const ESPERA_MAX_MS = 8000;

/**
 * Solo lo que define el precio de un producto. El catálogo completo pesa ~1 MB y se baja una
 * vez al abrir el POS; esto se pide seguido y debe ser chico.
 */
async function fetchPrecios(filtros: string[]): Promise<PrecioActual[]> {
  if (!filtros.length) return [];
  const params = [
    ...["documentId", "price", "priceMember", "impuesto", "drug_type", "updatedAt"].map((f, i) => `fields[${i}]=${f}`),
    "populate[category][fields][0]=categoryName",
    "populate[category][fields][1]=slug",
    ...filtros,
    "pagination[page]=1",
    "pagination[pageSize]=5000",
  ].join("&");
  const res = await authFetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/api/products?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(ESPERA_MAX_MS),
  });
  if (!res.ok) throw new Error(`Error ${res.status} al consultar precios`);
  return ((await res.json()).data ?? []) as PrecioActual[];
}

/** Precios de los productos modificados desde `desde` (ISO). */
export function fetchPreciosDesde(desde: string): Promise<PrecioActual[]> {
  return fetchPrecios([`filters[updatedAt][$gte]=${encodeURIComponent(desde)}`]);
}

/** Precios de estos productos (los del carrito que se va a cobrar). */
export function fetchPreciosDe(documentIds: string[]): Promise<PrecioActual[]> {
  return fetchPrecios(
    [...new Set(documentIds)].map((id, i) => `filters[documentId][$in][${i}]=${encodeURIComponent(id)}`)
  );
}
