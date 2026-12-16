"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { fetchMisPermisos } from "@/api/getMisPermisos";
import { getToken } from "@/lib/auth";

/**
 * Permisos del rol del usuario, tal como están en Strapi (Users & Permissions).
 *
 * Solo sirven para no mostrar lo que el rol no puede usar (secciones del admin, botones):
 * quien protege los datos sigue siendo Strapi en cada ruta. Por eso, si no se pudieron
 * cargar (backend viejo, sin red), `puede` responde `true` y el POS se ve como antes en
 * vez de quedarse sin menú.
 */
/**
 * Casilla Caja-pos → cambiarSucursal del rol: ve el botón "Cambiar sucursal" del navbar para
 * pasar a otra farmacia con la caja abierta. Solo ese botón: al abrir caja siempre se puede
 * elegir farmacia.
 */
export const PERMISO_CAMBIAR_SUCURSAL = "api::caja-pos.caja-pos.cambiarSucursal";

/**
 * Casilla Pos-admin → verTodasSucursales: ve los historiales (ventas, cajas, devoluciones,
 * facturas, compras) de
 * todas las farmacias. Sin ella, solo los de la farmacia de su computadora (`useAlcanceSucursal`).
 */
export const PERMISO_VER_TODAS_SUCURSALES = "api::pos-admin.pos-admin.verTodasSucursales";

/**
 * Casilla Pos-admin → exportarCSV: ve los botones de descargar CSV (historiales, dashboard,
 * caducidades, rastreo de lotes). El CSV del catálogo de Productos va con export.exportProducts.
 */
export const PERMISO_EXPORTAR_CSV = "api::pos-admin.pos-admin.exportarCSV";

/**
 * Casilla Pos-admin → editarPrecio: puede teclear el precio de una línea en el carrito (en la
 * práctica, hacer descuentos). La venta registra esas líneas con `precioManual` y `precioLista`.
 */
export const PERMISO_EDITAR_PRECIO = "api::pos-admin.pos-admin.editarPrecio";

/** Acción de Users & Permissions de un content type: permisoApi("venta-pos", "update"). */
export const permisoApi = (contentType: string, accion: string) => `api::${contentType}.${contentType}.${accion}`;

interface PermisosContextType {
  /** Ya se sabe qué puede el usuario (o falló la consulta y se muestra todo). */
  listo: boolean;
  puede: (accion: string) => boolean;
}

const PermisosContext = createContext<PermisosContextType>({
  listo: false,
  puede: () => false,
});

export function PermisosProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [permisos, setPermisos] = useState<Set<string> | null>(null);
  const [listo, setListo] = useState(false);
  // JWT con el que se cargaron. Se revisa en cada navegación porque el login no recarga la
  // página: al entrar con otro usuario hay que volver a pedirlos. Es ref y no estado para que
  // guardarlo no vuelva a correr el efecto (y descarte la respuesta en curso).
  const tokenCargado = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const token = getToken();
    if (token === tokenCargado.current) return;
    tokenCargado.current = token;
    setPermisos(null);
    setListo(false);
    if (!token) return;
    // Si cambia la sesión antes de que responda, la respuesta vieja se ignora.
    const vigente = () => tokenCargado.current === token;
    fetchMisPermisos()
      .then((r) => vigente() && setPermisos(new Set(r.permisos)))
      .catch(() => vigente() && setPermisos(null))
      .finally(() => vigente() && setListo(true));
  }, [pathname]);

  // Mientras cargan: no (nada aparece para luego desaparecer). Si fallaron: sí (como antes).
  const puede = useCallback(
    (accion: string) => (permisos === null ? listo : permisos.has(accion)),
    [permisos, listo],
  );

  return <PermisosContext.Provider value={{ listo, puede }}>{children}</PermisosContext.Provider>;
}

export function usePermisos() {
  return useContext(PermisosContext);
}
