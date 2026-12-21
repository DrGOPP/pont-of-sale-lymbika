"use client";

import type { StockLevel } from "@/api/posStock";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useMembershipName } from "@/api/getSiteConfig";
import { CartItem as CartItemType, cartItemKey, ProductType } from "@/types/product";
import { CartItem } from "@/components/cart-item";
import { CartPanelHeader } from "@/components/cart-panel-header";
import { CartTotals } from "@/components/cart-totals";
import { CheckoutDialog } from "@/components/checkout-dialog";
import { SaleCompleteDialog } from "@/components/sale-complete-dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ShoppingCart, BadgePercent, ScanBarcode, Building2, Tags } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/format";
import { useCaja } from "@/lib/caja-context";
import { useCartTotals } from "@/hooks/useCartTotals";
import { useCheckout } from "@/hooks/useCheckout";
import { fetchPreciosDe } from "@/api/getPreciosActuales";
import { aplicarPreciosACarrito, type PrecioActual } from "@/lib/precios-al-dia";
import { MANAGEMENT_FEE_RATE, itemNetPrice, tarifaConRecargoTarjeta, type ImpuestoLinea, type PriceMode } from "@/lib/pricing";
import { allowedPriceMode } from "@/lib/pos-config";
import { modoTarifa, mostrarSwitchTarifa, resumenReglas, tarifaDeModo } from "@/lib/tarifas";
import type { MetodoPago } from "@/types/venta";

interface CartPanelProps {
  items: CartItemType[];
  products: ProductType[];
  onAddProduct: (product: ProductType) => void;
  onUpdateQuantity: (itemKey: string, delta: number) => void;
  onRemoveItem: (itemKey: string) => void;
  onUpdatePrice: (itemKey: string, newPrice: number | undefined) => void;
  onUpdateImpuesto: (itemKey: string, impuesto: ImpuestoLinea | undefined) => void;
  onClear: () => void;
  /** Precios recién consultados, para el catálogo y los carritos. */
  onPreciosNuevos: (precios: PrecioActual[]) => void;
  /** Mientras se cobra, los cambios de precio no mueven el total de este carrito. */
  onCobroAbierto: (abierto: boolean) => void;
  onSaleComplete: (items: CartItemType[], levels?: StockLevel[]) => void;
  /** `null` = el carrito sigue la tarifa por defecto de la farmacia. */
  priceMode: PriceMode | null;
  onSetPriceMode: (mode: PriceMode | null) => void;
  isActive: boolean;
  onActivate: () => void;
  onClose?: () => void;
  onAddCart?: () => void;
  cartNumber: number;
}

export function CartPanel({
  items,
  products,
  onAddProduct,
  onUpdateQuantity,
  onRemoveItem,
  onUpdatePrice,
  onUpdateImpuesto,
  onClear,
  onPreciosNuevos,
  onCobroAbierto,
  onSaleComplete,
  priceMode: savedPriceMode,
  onSetPriceMode,
  isActive,
  onActivate,
  onClose,
  onAddCart,
  cartNumber,
}: CartPanelProps) {
  const { caja, posConfig } = useCaja();
  const membershipName = useMembershipName();
  // Sin tipo de cambio (farmacia que no acepta dólares) se divide entre 1 y no se muestra USD.
  const tipoCambio = caja?.tipoCambio || 1;
  const priceMode = allowedPriceMode(savedPriceMode, posConfig);
  // La tarifa extra del carrito, si es una; las funciones de precio la reciben ya resuelta.
  const tarifa = tarifaDeModo(priceMode, posConfig.tarifas);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [saleResult, setSaleResult] = useState<{ paymentMethod: MetodoPago; change: number; cardCharge: number } | null>(null);
  const [barcodeInput, setBarcodeInput] = useState("");

  const { total, subtotal, iva, ahorro, getPrice, ivaBreakdown, managementFee, feeBase, aumentoTarifa } =
    useCartTotals(items, priceMode, tarifa);

  const { handleConfirm } = useCheckout({
    items,
    subtotal,
    iva,
    total,
    priceMode,
    ivaBreakdown,
    managementFee,
    tarifa,
    aumentoTarifa,
    feeBase,
    getPrice,
    onSaleComplete,
    setCheckoutOpen,
    setSaleResult,
  });

  const [revisando, setRevisando] = useState(false);

  // El efecto cubre todas las salidas del cobro: cancelar, vender o cerrar el carrito.
  useEffect(() => {
    if (!checkoutOpen) return;
    onCobroAbierto(true);
    return () => onCobroAbierto(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutOpen]);

  /**
   * Antes de cobrar se confirma el precio con el servidor: si una compra acaba de cambiar el
   * costo, la caja abierta todavía trae el anterior. Si no responde se avisa y se deja cobrar.
   */
  async function abrirCobro() {
    if (revisando) return;
    setRevisando(true);
    let actuales = items;
    try {
      const precios = await fetchPreciosDe(items.flatMap((i) => (i.type === "product" ? [i.product.documentId] : [])));
      actuales = aplicarPreciosACarrito(items, precios);
      onPreciosNuevos(precios);
      const cambios = items.flatMap((antes, i) => {
        const ahora = actuales[i];
        if (antes.type !== "product" || fmtMoney(getPrice(antes)) === fmtMoney(getPrice(ahora))) return [];
        return [`${antes.product.productName}: ${fmtMoney(getPrice(antes))} → ${fmtMoney(getPrice(ahora))}`];
      });
      if (cambios.length) {
        toast.warning("Cambió el precio. Confirma el total con el cliente", { description: cambios.join(" · "), duration: 15000 });
      }
    } catch {
      toast.warning("No se pudieron confirmar los precios", {
        description: "Se cobra con los que ya tenía la caja. Revisa el total.",
        duration: 10000,
      });
    } finally {
      setRevisando(false);
    }
    const bajoCosto = actuales.flatMap((i) =>
      i.type === "product" && i.product.priceMember != null &&
      itemNetPrice(i, priceMode, tarifa, posConfig.ivaFronterizo) < i.product.priceMember - 0.005
        ? [`${i.product.productName} (costo ${fmtMoney(i.product.priceMember)})`]
        : []
    );
    if (bajoCosto.length) {
      toast.error("Se va a vender por debajo del costo", { description: bajoCosto.join(" · "), duration: 15000 });
    }
    setCheckoutOpen(true);
  }

  function handleBarcodeScan(code: string) {
    const term = code.trim().toLowerCase();
    const product = products.find((p) => p.barCode?.trim().toLowerCase() === term);
    if (product) {
      onAddProduct(product);
      setBarcodeInput("");
    }
  }

  return (
    <aside
      className={cn(
        "flex h-full flex-1 flex-col overflow-hidden bg-white border-r cursor-pointer min-w-65",
        isActive && "ring-2 ring-primary ring-inset"
      )}
      onClick={onActivate}
    >
      <CartPanelHeader
        cartNumber={cartNumber}
        itemCount={items.length}
        onAddCart={onAddCart}
        onClose={onClose}
      />

      {/* Barcode scanner input */}
      <div className="border-b px-4 py-2" onClick={(e) => e.stopPropagation()}>
        <div className="relative">
          <ScanBarcode className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Escanear código de barras..."
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && barcodeInput.trim()) handleBarcodeScan(barcodeInput.trim());
            }}
            onFocus={onActivate}
            className="h-9 w-full rounded-md border bg-transparent pl-9 pr-3 text-sm outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-gray-400">
          <ShoppingCart className="h-16 w-16 stroke-1" />
          <p className="italic">No hay productos</p>
          <p className="text-xs">Seleccione productos para agregar</p>
        </div>
      ) : (
        <>
          <ScrollArea className="min-h-0 flex-1 px-4 py-2" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-2">
              {items.map((item) => (
                <CartItem
                  key={cartItemKey(item)}
                  item={item}
                  priceMode={priceMode}
                  tarifa={tarifa}
                  onUpdateQuantity={onUpdateQuantity}
                  onRemoveItem={onRemoveItem}
                  onUpdatePrice={onUpdatePrice}
                  onUpdateImpuesto={onUpdateImpuesto}
                />
              ))}
            </div>
          </ScrollArea>

          {posConfig.precioMiembro && (
            <div className="flex items-center justify-between border-t px-4 py-3" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <BadgePercent className="h-4 w-4 text-emerald-500" />
                <span className="text-sm font-medium">Precio {membershipName}</span>
              </div>
              <Switch
                checked={priceMode === "member"}
                onCheckedChange={(v) => onSetPriceMode(v ? "member" : "regular")}
              />
            </div>
          )}

          {posConfig.precioProveedor && (
            <div className="flex items-center justify-between border-t px-4 py-3" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-indigo-500" />
                <div>
                  <span className="text-sm font-medium">Precio de proveedor</span>
                  <p className="text-xs text-muted-foreground">
                    Incluye management fee del {MANAGEMENT_FEE_RATE * 100}%
                  </p>
                </div>
              </div>
              <Switch
                checked={priceMode === "proveedor"}
                onCheckedChange={(v) => onSetPriceMode(v ? "proveedor" : "regular")}
              />
            </div>
          )}

          {/* Una por tarifa extra de la farmacia; encender una apaga las demás (y membresía
              y proveedor), porque el carrito guarda un solo modo. El resumen es para el cajero.
              Las de solo categoría aparecen cuando el carrito trae un producto de esa categoría. */}
          {posConfig.tarifas
            .filter((t) => mostrarSwitchTarifa(t, items, priceMode === modoTarifa(t)))
            .map((t) => (
              <div key={t.nombre} className="flex items-center justify-between border-t px-4 py-3" onClick={(e) => e.stopPropagation()}>
                <div className="flex min-w-0 items-center gap-2">
                  <Tags className="h-4 w-4 shrink-0 text-teal-500" />
                  <div className="min-w-0">
                    <span className="text-sm font-medium">{t.nombre}</span>
                    {t.mostrarPorcentaje && <p className="text-xs text-muted-foreground">{resumenReglas(t)}</p>}
                  </div>
                </div>
                <Switch
                  checked={priceMode === modoTarifa(t)}
                  onCheckedChange={(v) => onSetPriceMode(v ? modoTarifa(t) : "regular")}
                />
              </div>
            ))}

          <CartTotals
            subtotal={subtotal}
            total={total}
            ahorro={ahorro}
            priceMode={priceMode}
            ivaBreakdown={ivaBreakdown}
            tipoCambio={tipoCambio}
            showUSD={posConfig.pagoUSD}
            onCheckout={() => void abrirCobro()}
            revisando={revisando}
          />
        </>
      )}

      <SaleCompleteDialog
        open={saleResult !== null}
        paymentMethod={saleResult?.paymentMethod ?? "efectivo"}
        change={saleResult?.change ?? 0}
        cardCharge={saleResult?.cardCharge ?? 0}
        onClose={() => { setSaleResult(null); onSetPriceMode(null); onClear(); }}
      />

      <CheckoutDialog
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        total={total}
        tipoCambio={tipoCambio}
        isMember={priceMode === "member"}
        conRecargoTarjeta={tarifaConRecargoTarjeta(priceMode, tarifa)}
        managementFee={managementFee}
        feeBase={feeBase}
        allowUSD={posConfig.pagoUSD}
        allowTarjeta={posConfig.pagoTarjeta}
        allowTransfe={posConfig.pagoTransferencia}
        onConfirm={handleConfirm}
      />
    </aside>
  );
}
