import type { ProveedorType } from "@/types/proveedor";
import { normalizar } from "@/lib/cfdi";

/**
 * Qué producto del catálogo es cada clave del proveedor, y qué proveedor es cada RFC. Se aprende
 * al confirmar la compra (no al elegir: una equivocación corregida antes de guardar no se queda).
 *
 * Vive en esta computadora: el catálogo y el proveedor todavía no tienen dónde guardarlo en Strapi.
 */
const KEY = "pos_relaciones_proveedor";

interface Relaciones {
  productos: Record<string, string>;
  proveedores: Record<string, string>;
}

function leer(): Relaciones {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Relaciones>;
    return { productos: r.productos ?? {}, proveedores: r.proveedores ?? {} };
  } catch {
    return { productos: {}, proveedores: {} };
  }
}

const llave = (rfc: string, clave: string) => `${rfc}|${clave}`;

/** documentId del producto que se usó la última vez para esa clave del proveedor. */
export function productoRecordado(rfc: string, clave: string): string | undefined {
  return leer().productos[llave(rfc, clave)];
}

export function recordarRelaciones(
  rfc: string,
  proveedorDocId: string,
  productos: { clave: string; product: string }[]
) {
  if (!rfc) return;
  const r = leer();
  if (proveedorDocId) r.proveedores[rfc] = proveedorDocId;
  for (const p of productos) r.productos[llave(rfc, p.clave)] = p.product;
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // Sin espacio no se recuerda; la compra ya quedó guardada.
  }
}

const nombreComparable = (nombre: string) =>
  normalizar(nombre).replace(/( s ?a( p ?i)?( b)?)?( de c ?v)?$/, "").replace(/ s de r ?l$/, "").trim();

/** El proveedor de la factura: el recordado para ese RFC o el que se llame igual. */
export function proveedorDeFactura(
  rfc: string,
  nombre: string,
  proveedores: ProveedorType[]
): ProveedorType | undefined {
  const recordado = leer().proveedores[rfc];
  const buscado = nombreComparable(nombre);
  const iguales = buscado ? proveedores.filter((p) => nombreComparable(p.name) === buscado) : [];
  return proveedores.find((p) => p.documentId === recordado) ?? (iguales.length === 1 ? iguales[0] : undefined);
}
