import { getUser } from "@/lib/auth";
import type { FacturaCargada, LocalPurchaseItem, PendienteFactura } from "@/components/admin/purchase/types";

/**
 * Captura de compra sin terminar. Antes vivía solo en memoria: un clic fuera de la ventana, una
 * recarga o la sesión vencida borraban la factura completa.
 *
 * Es por usuario porque la computadora se comparte entre turnos. El archivo adjunto no se puede
 * guardar aquí; solo su nombre, para pedir que lo adjunten otra vez.
 */
export interface BorradorCompra {
  opKey: string;
  step: "proveedor" | "items" | "confirm";
  proveedorDocId: string;
  destino: string;
  notas: string;
  archivoNombre: string | null;
  items: LocalPurchaseItem[];
  pendientes: PendienteFactura[];
  factura: FacturaCargada | null;
  /** La compra ya se guardó y se cortó al ingresar inventario o actualizar productos. */
  compraGuardada: string | null;
}

const key = () => `pos_borrador_compra:v1:${getUser()?.id ?? "sin-usuario"}`;

export function leerBorrador(): BorradorCompra | null {
  try {
    const raw = localStorage.getItem(key());
    const b = raw ? (JSON.parse(raw) as BorradorCompra) : null;
    return b && b.opKey && Array.isArray(b.items) && Array.isArray(b.pendientes) ? b : null;
  } catch {
    return null;
  }
}

export function guardarBorrador(borrador: BorradorCompra) {
  try {
    localStorage.setItem(key(), JSON.stringify(borrador));
  } catch {
    // Sin localStorage la captura sigue en memoria, como antes.
  }
}

export function borrarBorrador() {
  try {
    localStorage.removeItem(key());
  } catch {
    // Nada que borrar.
  }
}
