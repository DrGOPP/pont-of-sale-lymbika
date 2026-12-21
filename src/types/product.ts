import { ServiceRateType } from "@/types/service";
import type { ImpuestoLinea, PriceMode } from "@/lib/pricing";

export interface Product {
  id: string;
  name: string;
  price: number;
  stock: number;
  category: string;
  emoji: string;
  requiresPrescription?: boolean;
}

export type SelectedLot = {
  documentId: string;
  lotNumber: string;
  expirationDate: string | null;
};

export type CartItem =
  // selectedLot es opcional: un producto aún sin lotes capturados se vende solo por stock_central.
  // overrideImpuesto corrige el impuesto solo para esta venta; no existe en la rama service
  // porque los servicios son exentos y no se editan.
  | {
      type: "product";
      product: ProductType;
      quantity: number;
      overridePrice?: number;
      overrideImpuesto?: ImpuestoLinea;
      selectedLot?: SelectedLot;
    }
  | { type: "service"; serviceRate: ServiceRateType; quantity: number; overridePrice?: number };

export function cartItemKey(item: CartItem): string {
  if (item.type !== "product") return `s-${item.serviceRate.id}`;
  return item.selectedLot
    ? `p-${item.product.id}-${item.selectedLot.documentId}`
    : `p-${item.product.id}`;
}

export type GridItem =
  | { type: "product"; data: ProductType }
  | { type: "service"; data: ServiceRateType };

export type Cart = {
  id: number;
  items: CartItem[];
  /**
   * Tarifa del carrito. Excluyente por construcción: ver PriceMode. `null` = no se eligió y
   * sigue la tarifa por defecto de la farmacia (`allowedPriceMode` en lib/pos-config.ts).
   */
  priceMode: PriceMode | null;
};

export type ProductType = {
  id: number;
  documentId: string;
  productName: string;
  slug: string;
  active: boolean;
  price: number | null;
  priceMember: number | null;
  /** Enum de Strapi ["iva0","iva8","iva16"]. Sin tipar a propósito: dato crudo de la API
   *  que se valida en `itemImpuesto`. Nulo en productos previos al campo. */
  impuesto?: string | null;
  /** Solo lo pide `useGetProductsPage` (tabla de admin). Ningún componente lo lee hoy. */
  tipo?: string;
  images: {
    id: number;
    url: string;
  }[];
  category: {
    id: number;
    categoryName: string;
    slug: string;
  };
  sal: string;
  conReceta: boolean;
  /** Enum de Strapi: genérico o de patente. Nulo en los productos que no lo tienen capturado. */
  drug_type?: DrugType | null;
  /**
   * Ficha clínica (Lymbika-Backend/docs/ficha-clinica-productos.md). Solo los pide
   * `useGetProductsPage` para la columna "Ficha" del admin. `estadoFicha` nulo =
   * producto sin ficha capturada.
   */
  estadoFicha?: "pendiente" | "revisada" | null;
  fuenteInfo?: string | null;
  fraccion?: string | null;
  tipoProducto?: string | null;
  /** Ausente en el catálogo del POS: solo lo pide `useGetProductsPage`. */
  sku?: string;
  barCode: string;
  stock_central: number;
  /** Solo para ordenar por antigüedad en el POS; no se muestra en ninguna tarjeta. */
  createdAt?: string;
  /** Última modificación en Strapi: desde ahí se piden los cambios de precio. */
  updatedAt?: string;
  inventory_lots?: InventoryLotOnProduct[];
  /**
   * Stock de la farmacia de la caja. Solo viene cuando el backend está en modo por farmacia:
   * el catálogo lo filtra a esa farmacia, así que trae 0 o 1 fila. `undefined` = modo legacy,
   * donde el stock que se vende es `stock_central`. Usar siempre `localStock()`.
   */
  pharmacy_stocks?: { stock: number; min_stock: number | null }[];
};

export type DrugType = "generic" | "branded";

export type InventoryLotOnProduct = {
  id: number;
  documentId: string;
  lotNumber: string;
  expirationDate: string | null;
  initialQuantity: number;
  currentAmount: number;
  state: "activo" | "agotado" | "vencido";
};