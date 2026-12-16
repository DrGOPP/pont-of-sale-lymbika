"use client";

import { CartItem as CartItemType, cartItemKey } from "@/types/product";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Layers, ShieldCheck, Trash2 } from "lucide-react";
import { isPerPharmacy, localStock, lotAvailable } from "@/lib/stock";
import { urlImagen } from "@/lib/media";
import { PriceEditor } from "./price-editor";
import { QuantityControls } from "./quantity-controls";
import { SENTINEL_EXPIRATION } from "@/lib/lotes";
import {
  itemFeeAmount,
  itemFeeRate,
  itemHasSpecialPrice,
  itemImpuesto,
  itemUnitPrice,
  type ImpuestoLinea,
  type PriceMode,
} from "@/lib/pricing";
import { TaxChip } from "./tax-chip";
import { esModoTarifa, type TarifaExtra } from "@/lib/tarifas";
import { fmtMoney, fmtPct } from "@/lib/format";

interface ProductCartItemProps {
  item: Extract<CartItemType, { type: "product" }>;
  priceMode: PriceMode;
  tarifa?: TarifaExtra | null;
  onUpdateQuantity: (itemKey: string, delta: number) => void;
  onRemoveItem: (itemKey: string) => void;
  onUpdatePrice: (itemKey: string, newPrice: number | undefined) => void;
  onUpdateImpuesto: (itemKey: string, impuesto: ImpuestoLinea | undefined) => void;
}

export function ProductCartItem({ item, priceMode, tarifa, onUpdateQuantity, onRemoveItem, onUpdatePrice, onUpdateImpuesto }: ProductCartItemProps) {
  const key = cartItemKey(item);
  const { product, quantity } = item;
  const displayPrice = itemUnitPrice(item, priceMode, tarifa);
  const hasOverride = item.overridePrice !== undefined;
  const specialPrice = itemHasSpecialPrice(item, priceMode, tarifa);
  const feeAmount = itemFeeAmount(item, priceMode, tarifa);
  const feeRate = itemFeeRate(item, priceMode, tarifa);
  const esTarifaExtra = esModoTarifa(priceMode);
  const imageUrl = urlImagen(product.images?.[0]?.url, 128);
  const lot = item.selectedLot;
  const showCaducidad = lot?.expirationDate && lot.expirationDate < SENTINEL_EXPIRATION;
  // Avisos, no topes: la venta se permite y el servidor completa con otros lotes o sin lote.
  const enLote = lotAvailable(item);
  const excedeLote = enLote !== null && item.quantity > enLote;
  const stockFarmacia = isPerPharmacy(item.product) ? localStock(item.product) : null;
  const excedeStock = stockFarmacia !== null && item.quantity > stockFarmacia;

  return (
    <div className="group rounded-lg border p-2">
      <div className="flex items-center gap-2">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={product.productName}
            className="h-10 w-10 shrink-0 rounded object-cover"
          />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-muted text-lg">
            💊
          </div>
        )}
        <span
          className="block w-0 flex-1 truncate text-sm font-medium"
          title={product.productName}
        >
          {product.productName}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => onRemoveItem(key)}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      {product.conReceta && (
        <div className="mt-1 flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>Requiere receta médica</span>
        </div>
      )}

      {lot && (
        <div className="mt-1 flex items-center gap-1 pl-12 text-xs text-muted-foreground">
          <Layers className="h-3 w-3 shrink-0" />
          <span className="truncate">
            Lote: {lot.lotNumber}
            {showCaducidad ? ` · Cad: ${lot.expirationDate}` : ""}
          </span>
        </div>
      )}

      {(excedeLote || excedeStock) && (
        <div className="mt-1 flex items-start gap-1 pl-12 text-xs text-amber-700">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            {excedeStock
              ? `Solo hay ${stockFarmacia} en esta farmacia: quedará en ${(stockFarmacia ?? 0) - item.quantity}.`
              : `El lote ${lot?.lotNumber} tiene ${enLote}: el resto se toma de otro lote.`}
          </span>
        </div>
      )}

      <div className="mt-1 flex items-center justify-between pl-12">
        <PriceEditor
          displayPrice={displayPrice}
          hasOverride={hasOverride}
          specialPrice={specialPrice}
          itemKey={key}
          onUpdatePrice={onUpdatePrice}
          variant="product"
        />
        <QuantityControls
          quantity={quantity}
          itemKey={key}
          onUpdateQuantity={onUpdateQuantity}
        />
        <span className={`text-sm font-semibold ${hasOverride ? "text-amber-600" : specialPrice ? "text-emerald-400" : ""}`}>
          {fmtMoney(displayPrice * quantity)}
        </span>
      </div>

      {/* Fila propia: la de arriba ya va apretada a 260px de panel. */}
      <div className="mt-1 flex items-center gap-1.5 pl-12">
        <TaxChip
          impuesto={itemImpuesto(item)}
          hasOverride={item.overrideImpuesto !== undefined}
          itemKey={key}
          onUpdateImpuesto={onUpdateImpuesto}
        />
        {/* Con "mostrar porcentaje" apagado en la tarifa, la línea solo muestra el precio (en
            verde); el fee de proveedor se sigue mostrando como siempre. */}
        {feeAmount > 0 && (!esTarifaExtra || tarifa?.mostrarPorcentaje) && (
          // El fee o el aumento ya están dentro del precio de arriba; esto solo explica de
          // dónde salen. Es para el cajero: el ticket no lo imprime.
          <span
            className={`rounded-md border border-dashed px-1.5 text-xs ${esTarifaExtra ? "border-teal-300 text-teal-600" : "border-indigo-300 text-indigo-600"}`}
            title={`Incluye ${esTarifaExtra ? `aumento de ${tarifa?.nombre ?? "la tarifa"}` : "management fee"} de ${fmtMoney(feeAmount * quantity)}`}
          >
            +{fmtPct(feeRate * 100)}{esTarifaExtra ? "" : " fee"}
          </span>
        )}
        {esTarifaExtra && !specialPrice && !hasOverride && (
          // Ninguna regla de la tarifa le aplica (o falta su precio base): que el cajero vea por qué.
          <span className="text-xs text-muted-foreground" title={`${tarifa?.nombre ?? "La tarifa"} no tiene regla para este producto`}>
            precio normal
          </span>
        )}
      </div>
    </div>
  );
}
