import type { PharmacyMarca } from "@/types/pharmacy";
import { urlImagen, urlOriginal } from "@/lib/media";

/**
 * Apariencia del POS por farmacia (componente `pharmacy.marca` en Strapi).
 *
 * Sin capturar = la de Lymbika, igual que antes de que existiera. Solo cambia el color
 * principal (`--primary`: navbar, botones, carrito activo); grises, fondos y los colores de
 * aviso (rojo, ámbar, verde) se quedan, porque significan algo. El login y las facturas no
 * usan la marca de la farmacia.
 */
export interface Marca {
  /** `#RRGGBB` validado, o `null` = el color de siempre. */
  colorPrincipal: string | null;
  /** Logo del navbar. */
  logoUrl: string;
  /** Logo de tickets y corte de caja (blanco y negro, para la impresora térmica). */
  logoTicketUrl: string;
}

export const LOGO_DEFAULT = "/logo.svg";
export const LOGO_TICKET_DEFAULT = "/Logotipo-print.png";

export const DEFAULT_MARCA: Marca = {
  colorPrincipal: null,
  logoUrl: LOGO_DEFAULT,
  logoTicketUrl: LOGO_TICKET_DEFAULT,
};

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Junta lo capturado con los defaults. Strapi ya valida el formato del color, pero un valor
 * mal escrito no debe dejar el POS sin color: se ignora y queda el de siempre.
 */
export function resolveMarca(raw: PharmacyMarca | null | undefined): Marca {
  const color = raw?.colorPrincipal?.trim() ?? "";
  return {
    colorPrincipal: HEX.test(color) ? color : null,
    // El navbar lo pinta a 36 px: la variante de 128 sobra y pesa poco (ver media.ts).
    logoUrl: raw?.logo?.url ? (urlImagen(raw.logo.url, 128) ?? LOGO_DEFAULT) : LOGO_DEFAULT,
    // El del ticket va original: la variante es WebP reducida y la térmica necesita nitidez.
    logoTicketUrl: raw?.logoTicket?.url ? urlOriginal(raw.logoTicket.url) : LOGO_TICKET_DEFAULT,
  };
}

/** Luminancia relativa (WCAG 2) de un `#RRGGBB`. */
function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

/**
 * Color del texto encima del color principal: blanco o casi negro. Se calcula y no se
 * captura para que un color claro (amarillo, verde limón) nunca deje botones con texto
 * blanco ilegible.
 *
 * Se prefiere blanco mientras contraste al menos 3:1 (mínimo WCAG para botones y texto en
 * negritas). Elegir siempre "el que contraste más" ponía texto negro sobre azules y verdes
 * medios (#1E88E5), donde se espera blanco.
 */
export function textoSobreColor(hex: string): string {
  const contrasteBlanco = 1.05 / (luminancia(hex) + 0.05);
  return contrasteBlanco >= 3 ? "#ffffff" : "#0a0a0a";
}

/** Escapa un valor para meterlo en un atributo del HTML de impresión. */
export function attr(valor: string): string {
  return valor.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Escapa texto capturado en Strapi (nombre de una tarifa) para el HTML de impresión. */
export function escHtml(valor: string): string {
  return valor.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
