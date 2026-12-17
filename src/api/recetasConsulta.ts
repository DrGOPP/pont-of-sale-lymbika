import { authFetch } from "@/lib/auth";

/**
 * Recetas que el doctor mandó desde su consultorio (Strapi `/api/consultas/pos/*`).
 * La farmacia solo recibe qué surtir: folio, paciente (nombre corto), doctor y
 * líneas; nunca la nota clínica. Se entra con el permiso de crear ventas.
 */
export type LineaRecetaConsulta = {
  producto: string | null; // documentId; null = medicamento escrito a mano por el doctor
  nombre: string;
  presentacion: string | null;
  cantidad: number;
  indicaciones: string | null;
};

export type RecetaConsulta = {
  documentId: string;
  folio: string;
  paciente: string;
  doctor: string | null;
  pedidoEn: string | null;
  consulta: string | null; // service-rate de la consulta a cobrar
  lineas: LineaRecetaConsulta[];
};

const BASE = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/consultas/pos`;

export async function getRecetasPendientes(pharmacyDocId: string): Promise<RecetaConsulta[]> {
  const res = await authFetch(`${BASE}/pedidos?farmacia=${encodeURIComponent(pharmacyDocId)}`);
  if (!res.ok) throw new Error(String(res.status));
  const json = await res.json();
  return (json.data ?? []) as RecetaConsulta[];
}

/** Marca la receta como surtida (después de cobrar la venta). */
export async function postSurtirReceta(documentId: string): Promise<void> {
  const res = await authFetch(`${BASE}/${documentId}/surtir`, { method: "POST" });
  if (!res.ok) throw new Error(String(res.status));
}
