import { CartItem } from "@/types/product";
import {
  itemFeeAmount,
  itemImpuesto,
  itemNetPrice,
  itemUnitPrice,
  type PriceMode,
} from "@/lib/pricing";
import { esModoTarifa, type TarifaExtra } from "@/lib/tarifas";
import { computeIvaBreakdown } from "@/lib/tax";

/** `tarifa`: la tarifa extra del carrito, ya resuelta (`tarifaDeModo`); `null` con otro modo. */
export function useCartTotals(items: CartItem[], mode: PriceMode, tarifa?: TarifaExtra | null) {
  function getPrice(item: CartItem): number {
    return itemUnitPrice(item, mode, tarifa);
  }

  // La base sin impuesto es el invariante de la línea; el bruto es esa base con la tasa
  // efectiva encima. En tarifa de proveedor los dos ya traen el management fee dentro,
  // porque el fee es parte del precio de la línea. Se agregan por línea (no por unidad)
  // para no acumular deriva de redondeo con cantidades grandes.
  const taxableLines = items.map((item) => ({
    impuesto: itemImpuesto(item),
    net: itemNetPrice(item, mode, tarifa) * item.quantity,
    gross: getPrice(item) * item.quantity,
  }));

  // Fuente única de verdad de los importes mostrados: viene cerrado en centavos, así que
  // subtotal + Σ filas de IVA siempre suma exacto el total impreso.
  const ivaBreakdown = computeIvaBreakdown(taxableLines);

  const subtotal = ivaBreakdown.subtotalCents / 100;
  const iva = ivaBreakdown.rows.reduce((sum, r) => sum + r.amountCents, 0) / 100;
  const total = ivaBreakdown.totalCents / 100;

  // Fee contenido en el total, solo para mostrarlo y guardarlo. NO se suma: ya está dentro
  // de cada línea. `feeBase` es la mercancía a precio de proveedor antes del fee.
  // En una tarifa extra la misma cuenta da el aumento, que se guarda en su propio campo
  // (`aumentoTarifa`) para no mezclarlo en los reportes con el fee de proveedor.
  const feeTotal =
    Math.round(items.reduce((sum, i) => sum + itemFeeAmount(i, mode, tarifa) * i.quantity, 0) * 100) / 100;
  const managementFee = mode === "proveedor" ? feeTotal : 0;
  const aumentoTarifa = esModoTarifa(mode) && tarifa ? feeTotal : 0;
  const feeBase = Math.round((total - managementFee) * 100) / 100;

  const totalRegular = items.reduce((sum, item) => {
    if (item.type === "product") return sum + (item.product.price ?? 0) * item.quantity;
    return sum + item.serviceRate.price * item.quantity;
  }, 0);
  const ahorro = mode === "member" ? totalRegular - total : 0;

  return { total, subtotal, iva, ahorro, getPrice, ivaBreakdown, feeBase, managementFee, aumentoTarifa };
}
