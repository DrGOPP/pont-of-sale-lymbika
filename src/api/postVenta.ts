import { AutorizacionCosto, LineaBajoCosto, VentaPayload } from "@/types/venta";
import { authFetch } from "@/lib/auth";

/**
 * El backend no registró la venta porque hay precios abajo del costo y falta la autorización de
 * un encargado, o la que se mandó no sirve (`rechazada`).
 */
export class BajoCostoError extends Error {
  constructor(
    message: string,
    readonly lineas: LineaBajoCosto[],
    readonly rechazada: boolean
  ) {
    super(message);
    this.name = "BajoCostoError";
  }
}

/**
 * Pregunta al backend, sin guardar nada, qué líneas quedarían abajo del costo. Vacío = se puede
 * cobrar; con `autorizacion`, vacío = además quedó aceptada. Lanza `BajoCostoError` si no sirve.
 */
export async function revisarCosto(
  venta: Pick<VentaPayload, "pharmacies" | "venta">,
  signal: AbortSignal,
  autorizacion?: AutorizacionCosto
): Promise<LineaBajoCosto[]> {
  const res = await authFetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/api/ventas-pos/revisar-costo`, {
    method: "POST",
    body: JSON.stringify({ data: venta, ...(autorizacion ? { autorizacion } : {}) }),
    signal,
  });
  const json = await res.json().catch(() => null);
  if (json?.error?.details?.code === "AUTORIZACION_INVALIDA") {
    throw new BajoCostoError(json.error.message, json.error.details.lineas ?? [], true);
  }
  if (!res.ok) throw new Error(`No se pudo revisar el costo (${res.status})`);
  return json?.data?.lineas ?? [];
}

export async function postVenta(venta: VentaPayload, autorizacion?: AutorizacionCosto): Promise<{ id: number; documentId: string }> {
  const url = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/ventas-pos`;

  const res = await authFetch(url, {
    method: "POST",
    body: JSON.stringify({ data: venta, ...(autorizacion ? { autorizacion } : {}) }),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    const code = errorData?.error?.details?.code;
    if (code === "BAJO_COSTO" || code === "AUTORIZACION_INVALIDA") {
      throw new BajoCostoError(errorData.error.message, errorData.error.details.lineas ?? [], code === "AUTORIZACION_INVALIDA");
    }
    throw new Error(
      errorData?.error?.message || `Error al registrar la venta (${res.status})`
    );
  }

  const json = await res.json();
  return { id: json.data.id as number, documentId: json.data.documentId as string };
}
