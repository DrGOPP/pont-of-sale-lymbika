"use client";

import { useState, useEffect, useCallback } from "react";
import { CajaType } from "@/types/caja";
import { authFetch } from "@/lib/auth";
import { inicioDiaOperativo } from "@/lib/dia-operativo";

export async function fetchCajaAbierta(pharmacyDocumentId?: string): Promise<CajaType | null> {
  // No la medianoche del navegador: ver lib/dia-operativo.ts.
  const fechaDesde = inicioDiaOperativo().toISOString();
  // La farmacia trae su configuración (tarifas, pagos), su marca (color y logos, solo la url),
  // sus tarifas extra y sus consultas asignadas (solo el documentId, para filtrar el catálogo).
  let url =
    `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/cajas-pos?filters[estado][$eq]=Abierta&filters[fecha][$gte]=${fechaDesde}&sort=fecha:desc&pagination[pageSize]=1` +
    `&populate[pharmacy][populate][posConfig]=true` +
    `&populate[pharmacy][populate][marca][populate][logo][fields][0]=url` +
    `&populate[pharmacy][populate][marca][populate][logoTicket][fields][0]=url` +
    // Tarifas extra con sus reglas; de la categoría basta el slug (el catálogo trae el mismo)
    // y el nombre para el resumen del switch.
    `&populate[pharmacy][populate][tarifas][populate][reglas][populate][categoria][fields][0]=slug` +
    `&populate[pharmacy][populate][tarifas][populate][reglas][populate][categoria][fields][1]=categoryName` +
    `&populate[pharmacy][populate][consultas][fields][0]=documentId`;
  if (pharmacyDocumentId) {
    url += `&filters[pharmacy][documentId][$eq]=${pharmacyDocumentId}`;
  }
  const res = await authFetch(url);
  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    throw new Error(errorData?.error?.message || `Error ${res.status}`);
  }
  const json = await res.json();
  const cajas: CajaType[] = json.data;
  return cajas.length > 0 ? cajas[0] : null;
}

export function useGetCajaAbierta(pharmacyDocumentId: string | null | undefined) {
  const [result, setResult] = useState<CajaType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCaja = useCallback(async () => {
    if (pharmacyDocumentId === undefined) return;
    if (!pharmacyDocumentId) {
      setResult(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setResult(await fetchCajaAbierta(pharmacyDocumentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [pharmacyDocumentId]);

  useEffect(() => {
    fetchCaja();
  }, [fetchCaja]);

  return { result, loading, error, refetch: fetchCaja };
}
