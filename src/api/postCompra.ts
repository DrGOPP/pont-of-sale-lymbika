import { authFetch } from "@/lib/auth";
import { CompraPayload } from "@/types/compra";

export async function postCompra(
  payload: CompraPayload,
  uploadId?: number
): Promise<string> {
  const url = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/compras-pos`;

  const body = {
    data: {
      ...payload,
      ...(uploadId !== undefined ? { archivo: uploadId } : {}),
    },
  };

  // Sin respuesta (o con un 5xx del proxy) no se sabe si la compra quedó. Reintentar en la misma
  // ventana es seguro por el `opKey`; cerrarla y capturar de nuevo sí la duplicaría.
  const sinConfirmar =
    "No se pudo confirmar si la compra se guardó. No cierres esta ventana ni la captures de nuevo: revisa la conexión y vuelve a dar Confirmar, no se duplicará.";
  let res: Response;
  try {
    res = await authFetch(url, {
      method: "POST",
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof TypeError) throw new Error(sinConfirmar);
    throw err;
  }
  if (res.status >= 500) throw new Error(sinConfirmar);

  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    throw new Error(
      errorData?.error?.message || `Error al registrar la compra (${res.status})`
    );
  }

  const json = await res.json();
  return json.data.documentId as string;
}
