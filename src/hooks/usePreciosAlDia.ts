import { useEffect, useRef } from "react";
import { fetchPreciosDesde } from "@/api/getPreciosActuales";
import { desdeCuando, type PrecioActual } from "@/lib/precios-al-dia";
import type { ProductType } from "@/types/product";

const CADA_MS = 60 * 1000;

/**
 * Trae cada minuto, y al volver a la pestaña, los precios que cambiaron desde que se bajó el
 * catálogo. Un fallo de red se ignora: se reintenta en la siguiente vuelta y, de todos modos,
 * el precio se revisa antes de cobrar.
 */
export function usePreciosAlDia(catalogo: ProductType[], aplicar: (precios: PrecioActual[]) => void) {
  const aplicarRef = useRef(aplicar);
  useEffect(() => { aplicarRef.current = aplicar; });

  useEffect(() => {
    let desde = desdeCuando(catalogo);
    if (!desde) return;
    let vivo = true;
    let pidiendo = false;

    async function revisar() {
      if (pidiendo || !desde || document.visibilityState === "hidden") return;
      pidiendo = true;
      try {
        const precios = await fetchPreciosDesde(desde);
        if (!vivo) return;
        aplicarRef.current(precios);
        const siguiente = desdeCuando(precios);
        if (siguiente && siguiente > desde) desde = siguiente;
      } catch {
        // Ver arriba.
      } finally {
        pidiendo = false;
      }
    }

    const t = setInterval(() => void revisar(), CADA_MS);
    const alVolver = () => void revisar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [catalogo]);
}
