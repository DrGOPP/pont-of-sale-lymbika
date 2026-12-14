"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useCaja } from "@/lib/caja-context";
import { textoSobreColor } from "@/lib/marca";

/**
 * Pinta el color principal de la farmacia de la caja abierta. Sobrescribe solo `--primary`
 * y su texto en `<html>`, así que todo lo que ya usa `bg-primary`, `text-primary`, etc.
 * cambia sin tocar componentes. Sin color capturado no hace nada (queda el de globals.css).
 *
 * El login conserva la apariencia de Lymbika: al cerrar sesión el contexto todavía trae la
 * caja anterior, así que hay que quitarlo explícitamente en esa ruta.
 */
export function MarcaTheme() {
  const { marca } = useCaja();
  const pathname = usePathname();
  const color = pathname === "/login" ? null : marca.colorPrincipal;

  useEffect(() => {
    if (!color) return;
    const root = document.documentElement.style;
    root.setProperty("--primary", color);
    root.setProperty("--primary-foreground", textoSobreColor(color));
    return () => {
      root.removeProperty("--primary");
      root.removeProperty("--primary-foreground");
    };
  }, [color]);

  return null;
}
