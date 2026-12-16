import type { PharmacyTarifa } from "@/types/pharmacy";
import type { CartItem, ProductType } from "@/types/product";
import { fmtPct } from "@/lib/format";

/**
 * Tarifas extra por farmacia (componente repetible `pharmacy.tarifa` en Strapi).
 *
 * Cada tarifa cobra `precioBase` (`priceMember` o `price`) más el % de la regla que le aplica
 * al producto. Reglas: patente y genérico por `drug_type`, o una categoría; si un producto
 * cae en dos, **gana la de categoría** (es la más específica). Lo que no cae en ninguna, un
 * producto sin el precio base capturado y las consultas se cobran a precio de mostrador.
 *
 * Una sola tarifa por carrito, igual que membresía y proveedor: el carrito la guarda como
 * `tarifa:<nombre>` (ver `PriceMode` en pricing.ts).
 */

export type GrupoRegla = "patente" | "generico" | "categoria";

export interface ReglaTarifa {
  grupo: GrupoRegla;
  /** Slug de la categoría (solo grupo `categoria`); el catálogo del POS ya trae el slug. */
  categoriaSlug: string | null;
  categoriaNombre: string | null;
  /** En por ciento, como se captura: `15` = 15%. */
  porcentaje: number;
}

export interface TarifaExtra {
  nombre: string;
  precioBase: "priceMember" | "price";
  activaPorDefecto: boolean;
  recargoTarjeta: boolean;
  mostrarEnTicket: boolean;
  /** El cajero ve el % (bajo el switch y en cada línea). Apagado, solo el nombre y el precio. */
  mostrarPorcentaje: boolean;
  reglas: ReglaTarifa[];
}

const PREFIJO = "tarifa:";

/** Modo de carrito de una tarifa extra. Se identifica por nombre: es lo que ve quien la captura. */
export function modoTarifa(t: TarifaExtra): `tarifa:${string}` {
  return `${PREFIJO}${t.nombre}`;
}

export function esModoTarifa(mode: string): mode is `tarifa:${string}` {
  return mode.startsWith(PREFIJO);
}

/** La tarifa extra de un modo de carrito, o `null` si el modo no es de tarifa o ya no existe. */
export function tarifaDeModo(mode: string, tarifas: TarifaExtra[]): TarifaExtra | null {
  if (!esModoTarifa(mode)) return null;
  const nombre = mode.slice(PREFIJO.length);
  return tarifas.find((t) => t.nombre === nombre) ?? null;
}

function porcentaje(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Valida lo capturado en Strapi. Se descarta en silencio lo que no se puede aplicar —una
 * regla de categoría sin categoría, un % inválido, una tarifa sin nombre o sin reglas, un
 * nombre repetido (el carrito identifica la tarifa por nombre)— en vez de cobrar mal.
 */
export function resolveTarifas(raw: PharmacyTarifa[] | null | undefined): TarifaExtra[] {
  const tarifas: TarifaExtra[] = [];
  for (const t of raw ?? []) {
    const nombre = t.nombre?.trim();
    if (!nombre || tarifas.some((x) => x.nombre === nombre)) continue;
    const reglas: ReglaTarifa[] = [];
    for (const r of t.reglas ?? []) {
      const pct = porcentaje(r.porcentaje);
      if (pct === null) continue;
      if (r.grupo === "patente" || r.grupo === "generico") {
        reglas.push({ grupo: r.grupo, categoriaSlug: null, categoriaNombre: null, porcentaje: pct });
      } else if (r.grupo === "categoria" && r.categoria?.slug) {
        reglas.push({
          grupo: "categoria",
          categoriaSlug: r.categoria.slug,
          categoriaNombre: r.categoria.categoryName ?? r.categoria.slug,
          porcentaje: pct,
        });
      }
    }
    if (!reglas.length) continue;
    tarifas.push({
      nombre,
      precioBase: t.precioBase === "price" ? "price" : "priceMember",
      activaPorDefecto: t.activaPorDefecto === true,
      recargoTarjeta: t.recargoTarjeta === true,
      mostrarEnTicket: t.mostrarEnTicket === true,
      // Vacío = sí: las tarifas capturadas antes del campo lo tienen en null y se veían con %.
      mostrarPorcentaje: t.mostrarPorcentaje !== false,
      reglas,
    });
  }
  return tarifas;
}

/** La regla que le aplica a un producto (categoría primero), o `null`. */
export function reglaDeProducto(product: ProductType, tarifa: TarifaExtra): ReglaTarifa | null {
  const slug = product.category?.slug;
  const porCategoria = slug ? tarifa.reglas.find((r) => r.grupo === "categoria" && r.categoriaSlug === slug) : undefined;
  if (porCategoria) return porCategoria;
  const grupo = product.drug_type === "branded" ? "patente" : product.drug_type === "generic" ? "generico" : null;
  return grupo ? tarifa.reglas.find((r) => r.grupo === grupo) ?? null : null;
}

/**
 * Aumento (fracción: 0.15 = 15%) que la tarifa le da al producto, o `null` si no le aplica y
 * va a precio de mostrador: sin regla, o sin el precio base capturado (cobrar el % sobre 0
 * regalaría el producto).
 */
export function aumentoDeTarifa(product: ProductType, tarifa: TarifaExtra | null | undefined): number | null {
  if (!tarifa || product[tarifa.precioBase] == null) return null;
  const regla = reglaDeProducto(product, tarifa);
  return regla ? regla.porcentaje / 100 : null;
}

/**
 * Si el switch de la tarifa se muestra en el carrito. Una tarifa que solo tiene reglas de
 * categoría (p. ej. "Insumo médico +15%") no le sirve a un carrito sin productos de esas
 * categorías, así que se esconde para no llenar el panel. Con alguna regla de patente o
 * genérico se muestra siempre, como antes.
 *
 * `activa`: encendida en este carrito. Se sigue mostrando aunque ya no tenga productos de su
 * categoría (se quitó el último): escondida y encendida, el cajero no podría apagarla y
 * seguiría aplicando su recargo de tarjeta sin que nadie lo vea.
 */
export function mostrarSwitchTarifa(tarifa: TarifaExtra, items: CartItem[], activa: boolean): boolean {
  if (activa || tarifa.reglas.some((r) => r.grupo !== "categoria")) return true;
  return items.some(
    (i) => i.type === "product" && tarifa.reglas.some((r) => r.categoriaSlug === i.product.category?.slug)
  );
}

/** Resumen de las reglas para el switch del carrito: "Patente +1% · Genérico +15%". */
export function resumenReglas(tarifa: TarifaExtra): string {
  const etiqueta = (r: ReglaTarifa) =>
    r.grupo === "patente" ? "Patente" : r.grupo === "generico" ? "Genérico" : r.categoriaNombre ?? "Categoría";
  return tarifa.reglas.map((r) => `${etiqueta(r)} +${fmtPct(r.porcentaje)}`).join(" · ");
}

/**
 * Nombre con que se muestran las ventas de la tarifa fija anterior ("Precio por tipo"): no
 * guardaron nombre, solo `esPrecioPorTipo`. Todas fueron de la misma tarifa.
 */
export const NOMBRE_TARIFA_ANTERIOR = "Precio R+C Farma";

/**
 * Tarifa extra con la que se cobró una venta y su aumento, o `null`. Lee los campos nuevos
 * (`tarifaNombre`, `aumentoTarifa`) y, para el historial, los de la tarifa anterior.
 */
export function tarifaDeVenta(v: {
  tarifaNombre?: string | null;
  aumentoTarifa?: number | string | null;
  esPrecioPorTipo?: boolean | null;
  aumentoPorTipo?: number | string | null;
}): { nombre: string; aumento: number } | null {
  // Strapi manda los decimales como string en algunas respuestas.
  if (v.tarifaNombre) return { nombre: v.tarifaNombre, aumento: Number(v.aumentoTarifa ?? 0) };
  if (v.esPrecioPorTipo) return { nombre: NOMBRE_TARIFA_ANTERIOR, aumento: Number(v.aumentoPorTipo ?? 0) };
  return null;
}
