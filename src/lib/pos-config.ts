import type { PharmacyPosConfig, PharmacyTarifa } from "@/types/pharmacy";
import type { PriceMode } from "@/lib/pricing";
import { esModoTarifa, modoTarifa, resolveTarifas, tarifaDeModo, type TarifaExtra } from "@/lib/tarifas";

/**
 * Configuración del POS por farmacia (componente `pharmacy.pos-config` en Strapi, más sus
 * tarifas extra del componente repetible `pharmacy.tarifa`).
 *
 * Todo viene encendido por defecto: una farmacia sin capturar se comporta como antes
 * de que existiera esta configuración. Solo un `false` explícito apaga algo.
 * El efectivo en pesos no se configura: siempre se acepta (la caja se cuadra en MXN).
 * Las tarifas extra son la excepción natural: sin capturar, no hay ninguna.
 */
export interface PosConfig {
  precioMiembro: boolean;
  precioProveedor: boolean;
  pagoUSD: boolean;
  pagoTarjeta: boolean;
  pagoTransferencia: boolean;
  /** Tarifas extra válidas, en el orden de Strapi. */
  tarifas: TarifaExtra[];
}

export const DEFAULT_POS_CONFIG: PosConfig = {
  precioMiembro: true,
  precioProveedor: true,
  pagoUSD: true,
  pagoTarjeta: true,
  pagoTransferencia: true,
  tarifas: [],
};

/** Junta lo capturado en Strapi con los defaults; `null` en un campo = no capturado = encendido. */
export function resolvePosConfig(
  raw: PharmacyPosConfig | null | undefined,
  tarifas?: PharmacyTarifa[] | null
): PosConfig {
  return {
    precioMiembro: raw?.precioMiembro ?? DEFAULT_POS_CONFIG.precioMiembro,
    precioProveedor: raw?.precioProveedor ?? DEFAULT_POS_CONFIG.precioProveedor,
    pagoUSD: raw?.pagoUSD ?? DEFAULT_POS_CONFIG.pagoUSD,
    pagoTarjeta: raw?.pagoTarjeta ?? DEFAULT_POS_CONFIG.pagoTarjeta,
    pagoTransferencia: raw?.pagoTransferencia ?? DEFAULT_POS_CONFIG.pagoTransferencia,
    tarifas: resolveTarifas(tarifas),
  };
}

/**
 * Tarifa con la que arranca un carrito: la primera marcada "activa por defecto", o mostrador.
 * Strapi no impide marcar varias; tomar la primera es predecible y coincide con lo que se ve
 * arriba en el admin.
 */
export function defaultPriceMode(config: PosConfig): PriceMode {
  const t = config.tarifas.find((x) => x.activaPorDefecto);
  return t ? modoTarifa(t) : "regular";
}

/**
 * Tarifa que de verdad aplica al carrito. `null` = el carrito no eligió (recién creado o
 * después de cobrar) y sigue la tarifa por defecto de la farmacia; así funciona aunque la
 * configuración llegue después que el carrito. Los carritos viven en sessionStorage, así que
 * uno puede traer una tarifa que la farmacia ya no ofrece (apagada, borrada o renombrada a
 * media jornada, o la vieja "porTipo"): en ese caso también se usa la de por defecto.
 * "regular" elegido a mano se respeta: es el cajero apagando la tarifa por defecto.
 */
export function allowedPriceMode(mode: PriceMode | string | null | undefined, config: PosConfig): PriceMode {
  if (mode === "regular") return "regular";
  if (mode === "member" && config.precioMiembro) return "member";
  if (mode === "proveedor" && config.precioProveedor) return "proveedor";
  if (mode && esModoTarifa(mode) && tarifaDeModo(mode, config.tarifas)) return mode;
  return defaultPriceMode(config);
}
