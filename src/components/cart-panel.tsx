"use client";

import type { StockLevel } from "@/api/posStock";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { revisarCostos, type LineaParaRevisar, type LineaRevisada } from "@/api/posStock";
import { BajoCostoDialog } from "@/components/bajo-costo-dialog";
import { huellaLineas, lineasParaRevisar, paraRevisar } from "@/lib/bajo-costo";
import { getRecetasPendientes, type RecetaConsulta } from "@/api/recetasConsulta";
import { RecetaAvisoDialog } from "@/components/receta-aviso-dialog";
import { confirmarReceta, type EstadoReceta, type RecetaEnCarrito } from "@/lib/receta-vigente";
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
import { useCaja } from "@/lib/caja-context";
import { useCartTotals } from "@/hooks/useCartTotals";
import { useCheckout } from "@/hooks/useCheckout";
import { MANAGEMENT_FEE_RATE, itemImpuesto, tarifaConRecargoTarjeta, type ImpuestoLinea, type PriceMode } from "@/lib/pricing";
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
  onSaleComplete: (items: CartItemType[], levels?: StockLevel[]) => void;
  /** `null` = el carrito sigue la tarifa por defecto de la farmacia. */
  priceMode: PriceMode | null;
  onSetPriceMode: (mode: PriceMode | null) => void;
  isActive: boolean;
  onActivate: () => void;
  onClose?: () => void;
  onAddCart?: () => void;
  cartNumber: number;
  /** Receta del doctor cargada en este carrito; sin receta el cobro sigue igual que siempre. */
  receta?: RecetaEnCarrito;
  /** La receta fue retirada: quitarla del carrito (y el carrito se vacía). */
  onQuitarReceta?: () => void;
  /** La receta cambió: vaciar el carrito y cargar la versión nueva. */
  onRecargarReceta?: (nueva: RecetaConsulta) => void;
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
  onSaleComplete,
  priceMode: savedPriceMode,
  onSetPriceMode,
  isActive,
  onActivate,
  onClose,
  onAddCart,
  cartNumber,
  receta,
  onQuitarReceta,
  onRecargarReceta,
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

  // ── Venta bajo costo ──
  // Antes de abrir el cobro, el servidor revisa cada línea contra el costo de lo que va a salir.
  // Si algo queda abajo pide al encargado; cancelar no crea venta ni toca el carrito. Si la
  // revisión falla (red o servidor anterior) el cobro sigue y el servidor marca la venta.
  const lineasCosto = lineasParaRevisar(items, getPrice, (i) => itemImpuesto(i, posConfig.ivaFronterizo));
  const huellaActual = huellaLineas(lineasCosto);
  const [autorizacion, setAutorizacion] = useState<{ token: string; huella: string } | null>(null);
  const [revision, setRevision] = useState<{ revisadas: LineaRevisada[]; lineas: LineaParaRevisar[] } | null>(null);
  const [revisando, setRevisando] = useState(false);
  const revisandoRef = useRef(false);
  // Una autorización solo vale para el carrito tal como se autorizó.
  const tokenVigente = autorizacion && autorizacion.huella === huellaActual ? autorizacion.token : null;

  // ── Receta del doctor ──
  // Antes de cobrar se vuelve a preguntar si sigue pendiente y sin cambios.
  const [avisoReceta, setAvisoReceta] = useState<Exclude<EstadoReceta, { estado: "vigente" }> | null>(null);

  async function iniciarCobro() {
    if (revisandoRef.current) return;
    if (receta) {
      revisandoRef.current = true;
      setRevisando(true);
      const r = await confirmarReceta(receta, caja?.pharmacy?.documentId ?? null, getRecetasPendientes);
      revisandoRef.current = false;
      setRevisando(false);
      if (r.estado !== "vigente") {
        setAvisoReceta(r);
        return;
      }
    }
    await revisarCostosYCobrar();
  }

  async function revisarCostosYCobrar() {
    if (revisandoRef.current) return;
    if (lineasCosto.length === 0 || (autorizacion && autorizacion.huella === huellaActual)) {
      setCheckoutOpen(true);
      return;
    }
    revisandoRef.current = true;
    setRevisando(true);
    try {
      const r = await revisarCostos(caja?.pharmacy?.documentId ?? null, lineasCosto);
      if (r.requiereAutorizacion) {
        setRevision({ revisadas: r.lineas, lineas: lineasCosto });
        return;
      }
      const revisar = paraRevisar(r.lineas);
      if (revisar.length) {
        toast.info("Queda para revisar el costo", {
          description: revisar
            .map((l) => `${l.productName ?? "Producto"}: ${l.estado === "sin-costo" ? "sin costo registrado" : "posible costo mal capturado"}`)
            .join(" · "),
        });
      }
      setCheckoutOpen(true);
    } catch {
      toast.warning("No se pudo revisar el costo antes de cobrar", {
        description: "La venta sigue. Si algo queda abajo del costo, el servidor la marcará para revisar.",
      });
      setCheckoutOpen(true);
    } finally {
      revisandoRef.current = false;
      setRevisando(false);
    }
  }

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
    autorizacionBajoCosto: tokenVigente,
    getPrice,
    onSaleComplete,
    setCheckoutOpen,
    setSaleResult,
  });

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
            onCheckout={() => void iniciarCobro()}
            cobrando={revisando}
          />
        </>
      )}

      <RecetaAvisoDialog
        aviso={avisoReceta}
        folio={receta?.folio ?? ""}
        onCerrar={() => setAvisoReceta(null)}
        onQuitar={() => {
          setAvisoReceta(null);
          onQuitarReceta?.();
          onClear();
        }}
        onRecargar={() => {
          const nueva = avisoReceta?.estado === "cambio" ? avisoReceta.nueva : null;
          setAvisoReceta(null);
          if (nueva) onRecargarReceta?.(nueva);
        }}
        onCobrarConfirmado={() => {
          setAvisoReceta(null);
          void revisarCostosYCobrar();
        }}
      />

      <BajoCostoDialog
        open={revision !== null}
        revisadas={revision?.revisadas ?? []}
        lineas={revision?.lineas ?? []}
        pharmacy={caja?.pharmacy?.documentId ?? null}
        onCancel={() => setRevision(null)}
        onAutorizado={(token, nombre) => {
          const huella = huellaLineas(revision?.lineas ?? []);
          setRevision(null);
          if (token) {
            setAutorizacion({ token, huella });
            toast.success(`Autorizado por ${nombre}`);
          }
          // Si el carrito cambió mientras se autorizaba, la huella no coincide y se revisa otra vez.
          if (huella === huellaActual) setCheckoutOpen(true);
        }}
      />

      <SaleCompleteDialog
        open={saleResult !== null}
        paymentMethod={saleResult?.paymentMethod ?? "efectivo"}
        change={saleResult?.change ?? 0}
        cardCharge={saleResult?.cardCharge ?? 0}
        onClose={() => { setSaleResult(null); setAutorizacion(null); onSetPriceMode(null); onClear(); }}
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
