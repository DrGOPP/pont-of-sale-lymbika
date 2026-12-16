"use client";

import { CartItem as CartItemType } from "@/types/product";
import { ServiceCartItem } from "@/components/cart/service-cart-item";
import { ProductCartItem } from "@/components/cart/product-cart-item";
import type { ImpuestoLinea, PriceMode } from "@/lib/pricing";
import type { TarifaExtra } from "@/lib/tarifas";

interface CartItemProps {
  item: CartItemType;
  priceMode: PriceMode;
  /** Tarifa extra del carrito, ya resuelta; solo la usan los productos. */
  tarifa?: TarifaExtra | null;
  onUpdateQuantity: (itemKey: string, delta: number) => void;
  onRemoveItem: (itemKey: string) => void;
  onUpdatePrice: (itemKey: string, newPrice: number | undefined) => void;
  onUpdateImpuesto: (itemKey: string, impuesto: ImpuestoLinea | undefined) => void;
}

export function CartItem({ item, priceMode, tarifa, onUpdateQuantity, onRemoveItem, onUpdatePrice, onUpdateImpuesto }: CartItemProps) {
  if (item.type === "service") {
    return (
      <ServiceCartItem
        item={item}
        priceMode={priceMode}
        onUpdateQuantity={onUpdateQuantity}
        onRemoveItem={onRemoveItem}
        onUpdatePrice={onUpdatePrice}
      />
    );
  }

  return (
    <ProductCartItem
      item={item}
      priceMode={priceMode}
      tarifa={tarifa}
      onUpdateQuantity={onUpdateQuantity}
      onRemoveItem={onRemoveItem}
      onUpdatePrice={onUpdatePrice}
      onUpdateImpuesto={onUpdateImpuesto}
    />
  );
}
