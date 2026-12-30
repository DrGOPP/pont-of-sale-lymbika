import { authFetch } from "@/lib/auth";

/**
 * Folio de la compra registrada que ya trae esa factura, o `null`. El UUID se guarda en las notas
 * de la compra (`Factura … · CFDI <uuid>`). Las canceladas no cuentan: esas sí se vuelven a capturar.
 */
export async function fetchCompraPorCfdi(uuid: string): Promise<string | null> {
  const url =
    `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/compras-pos?fields[0]=fecha` +
    `&filters[estado][$eq]=registrada&filters[notas][$containsi]=${encodeURIComponent(uuid)}&pagination[pageSize]=1`;
  const res = await authFetch(url);
  if (!res.ok) throw new Error(`Error ${res.status}`);
  const json = await res.json();
  const compra = json.data?.[0] as { id: number } | undefined;
  return compra ? `#${String(compra.id).padStart(5, "0")}` : null;
}
