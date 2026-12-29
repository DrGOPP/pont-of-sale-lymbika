import type { RecetaConsulta } from "@/api/recetasConsulta";

/**
 * Antes de cobrar un carrito que trae una receta del doctor se vuelve a pedir la lista de
 * recetas pendientes de la farmacia: el doctor pudo retirarla o cambiarla después de que se
 * cargó. Las ventas sin receta no pasan por aquí.
 */

/** Lo que se guarda por carrito al cargar la receta. `huella` falta en las cargadas antes de este cambio. */
export type RecetaEnCarrito = { id: string; folio: string; huella?: string };

export type EstadoReceta =
  | { estado: "vigente" }
  | { estado: "retirada" }
  | { estado: "cambio"; nueva: RecetaConsulta }
  | { estado: "sin-conexion" };

/** Lo que importa para surtir: consulta y cada línea (producto, nombre, presentación, cantidad, indicaciones). */
export function huellaReceta(r: Pick<RecetaConsulta, "consulta" | "lineas">): string {
  return JSON.stringify([
    r.consulta ?? null,
    r.lineas.map((l) => [l.producto ?? null, l.nombre, l.presentacion ?? null, l.cantidad, l.indicaciones ?? null]),
  ]);
}

/** Compara la receta del carrito con la lista de pendientes que devolvió el servidor. */
export function compararReceta(enCarrito: RecetaEnCarrito, pendientes: RecetaConsulta[]): EstadoReceta {
  const actual = pendientes.find((r) => r.documentId === enCarrito.id);
  if (!actual) return { estado: "retirada" };
  if (enCarrito.huella && enCarrito.huella !== huellaReceta(actual)) return { estado: "cambio", nueva: actual };
  return { estado: "vigente" };
}

/**
 * Consulta las pendientes y compara. Cualquier falla (red, servidor, sin farmacia) es
 * «sin-conexion»: no se pudo confirmar, y no se trata como retirada.
 */
export async function confirmarReceta(
  enCarrito: RecetaEnCarrito,
  pharmacyDocId: string | null,
  traerPendientes: (pharmacyDocId: string) => Promise<RecetaConsulta[]>
): Promise<EstadoReceta> {
  if (!pharmacyDocId) return { estado: "sin-conexion" };
  try {
    return compararReceta(enCarrito, await traerPendientes(pharmacyDocId));
  } catch {
    return { estado: "sin-conexion" };
  }
}

export const MENSAJE_RETIRADA = "El doctor retiró esta receta. No la surtas; confirma con él.";
