"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { EVENTO_COOKIES_BLOQUEADAS, destinoSeguro, sincronizarSesion } from "@/lib/auth";

/**
 * Mantiene la cookie `pos_jwt` y localStorage en el mismo estado (bug de sesión, dic-2026): al
 * abrir, en cada cambio de pantalla y al volver a la pestaña.
 * - JWT vigente: renueva la cookie; si estaba en /login (la cookie había vencido), vuelve sola a
 *   la pantalla pedida.
 * - JWT vencido: borra los dos y lleva a /login con «Tu sesión venció» y la pantalla pedida.
 * - Cookie bloqueada por el navegador: no sale de /login (proxy.ts la regresaría y recargaría sin
 *   fin); la pantalla de login avisa.
 * Las salidas son navegaciones completas para que el router no reuse nada precargado sin sesión.
 * No toca el carrito (sessionStorage) ni la farmacia elegida (`pos_pharmacy_id`).
 */
export function SesionSync() {
  const pathname = usePathname();

  useEffect(() => {
    const revisar = () => {
      const estado = sincronizarSesion();
      const enLogin = window.location.pathname === "/login";
      if (estado === "vencida" && !enLogin) {
        const pedida = window.location.pathname + window.location.search;
        window.location.replace(`/login?vencida=1&next=${encodeURIComponent(pedida)}`);
      } else if (estado === "cookie-bloqueada") {
        window.dispatchEvent(new Event(EVENTO_COOKIES_BLOQUEADAS));
      } else if (estado === "vigente" && enLogin) {
        window.location.replace(destinoSeguro(new URLSearchParams(window.location.search).get("next")));
      }
    };
    revisar();
    const alVolver = () => {
      if (document.visibilityState === "visible") revisar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [pathname]);

  return null;
}
