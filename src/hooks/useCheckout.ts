import { useRef, useState } from "react";
import { toast } from "sonner";
import { CartItem } from "@/types/product";
import { BajoCostoError, postVenta, revisarCosto } from "@/api/postVenta";
import { saleDispensed, type StockLevel } from "@/api/posStock";
import { avisoStockPendiente, flushPendingStock, runOrQueue } from "@/lib/pending-stock";
import { printReceipt } from "@/lib/print-receipt";
import { CARD_SURCHARGE_RATE } from "@/lib/checkout-math";
import { itemImpuesto, itemUnitPrice, tarifaConRecargoTarjeta, type PriceMode } from "@/lib/pricing";
import type { TarifaExtra } from "@/lib/tarifas";
import type { IvaBreakdown } from "@/lib/tax";
import { getUser } from "@/lib/auth";
import { useCaja } from "@/lib/caja-context";
import { useMembershipName } from "@/api/getSiteConfig";
import type { AutorizacionCosto, LineaBajoCosto, MetodoPago, VentaPayload } from "@/types/venta";

/** Lo que se espera la revisión previa antes de dejar cobrar sin ella. */
const ESPERA_REVISION_MS = 6000;

interface UseCheckoutParams {
  items: CartItem[];
  subtotal: number;
  iva: number;
  total: number;
  priceMode: PriceMode;
  ivaBreakdown: IvaBreakdown;
  managementFee: number;
  /** Tarifa extra del carrito, ya resuelta; `null` con mostrador, membresía o proveedor. */
  tarifa: TarifaExtra | null;
  /** Aumento de la tarifa extra contenido en `total`; 0 con cualquier otra tarifa. */
  aumentoTarifa: number;
  feeBase: number;
  getPrice: (item: CartItem) => number;
  /** `levels` = niveles reales que devolvió el servidor; ausente si el descuento quedó en la cola. */
  onSaleComplete: (items: CartItem[], levels?: StockLevel[]) => void;
  setCheckoutOpen: (val: boolean) => void;
  setSaleResult: (val: { paymentMethod: MetodoPago; change: number; cardCharge: number } | null) => void;
}

export function useCheckout({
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
}: UseCheckoutParams) {
  const { caja, refetchEfectivo, marca, posConfig } = useCaja();
  // La venta congela la tasa de la sucursal (16 % fuera de la frontera), no la del catálogo.
  const fronterizo = posConfig.ivaFronterizo;
  const membershipName = useMembershipName();
  const isMember = priceMode === "member";
  // La membresía cobra el 3% por tarjeta; una tarifa extra, si así se configuró.
  const conRecargo = tarifaConRecargoTarjeta(priceMode, tarifa);

  // Venta detenida por precio abajo del costo, en espera del encargado; `null` = ninguna.
  const [bajoCosto, setBajoCosto] = useState<{
    lineas: LineaBajoCosto[];
    error: string | null;
    loading: boolean;
    /** Se detectó al abrir el cobro: el cliente todavía no paga. */
    antesDeCobrar: boolean;
  } | null>(null);
  // Revisión previa en curso: mientras, no se puede confirmar el pago.
  const [revisando, setRevisando] = useState(false);
  const revision = useRef<AbortController | null>(null);
  // Autorización dada al abrir el cobro. Vive solo hasta que se cierra: incluye la contraseña.
  const autorizada = useRef<AutorizacionCosto | undefined>(undefined);
  const responder = useRef<((a: AutorizacionCosto | null) => void) | null>(null);

  function pedirAutorizacion(lineas: LineaBajoCosto[], error: string | null, antesDeCobrar = false) {
    setBajoCosto({ lineas, error, loading: false, antesDeCobrar });
    return new Promise<AutorizacionCosto | null>((resolve) => {
      responder.current = resolve;
    });
  }

  function responderAutorizacion(autorizacion: AutorizacionCosto | null) {
    if (autorizacion) setBajoCosto((prev) => prev && { ...prev, error: null, loading: true });
    responder.current?.(autorizacion);
    responder.current = null;
  }

  function cerrarCobro() {
    revision.current?.abort();
    revision.current = null;
    autorizada.current = undefined;
    setRevisando(false);
    setCheckoutOpen(false);
  }

  /**
   * Abre el cobro y, a la vez, pregunta si algo va abajo del costo, para resolverlo antes de
   * recibir el dinero. Si no hay respuesta deja cobrar: el backend revisa otra vez al registrar.
   */
  async function abrirCobro() {
    revision.current?.abort();
    autorizada.current = undefined;
    setCheckoutOpen(true);
    if (!items.some((i) => i.type === "product")) return;

    const control = new AbortController();
    revision.current = control;
    setRevisando(true);
    const limite = setTimeout(() => control.abort(), ESPERA_REVISION_MS);
    const venta = { pharmacies: caja?.pharmacy?.documentId, venta: lineasVenta() };
    try {
      let lineas = await revisarCosto(venta, control.signal);
      clearTimeout(limite);
      let error: string | null = null;
      while (lineas.length && revision.current === control) {
        const respuesta = await pedirAutorizacion(lineas, error, true);
        if (!respuesta) return cerrarCobro();
        const intento: AutorizacionCosto = { ...respuesta, lineas };
        try {
          lineas = await revisarCosto(venta, control.signal, intento);
          error = null;
          if (!lineas.length) autorizada.current = intento;
        } catch (err) {
          if (err instanceof BajoCostoError) lineas = err.lineas;
          error = err instanceof BajoCostoError ? err.message : "No se pudo validar con el servidor. Intenta de nuevo.";
        }
      }
    } catch (err) {
      if (revision.current === control) console.warn("Sin revisión previa del costo:", err);
    } finally {
      clearTimeout(limite);
      // Si ya se cerró o se abrió otro cobro, el estado es de ese otro.
      if (revision.current === control || revision.current === null) {
        setBajoCosto(null);
        setRevisando(false);
      }
    }
  }

  /** Registra la venta; si va abajo del costo, insiste hasta que la autoricen. `null` = la cancelaron. */
  async function registrarVenta(payload: VentaPayload) {
    let autorizacion = autorizada.current;
    try {
      for (;;) {
        try {
          return await postVenta(payload, autorizacion);
        } catch (err) {
          if (!(err instanceof BajoCostoError)) throw err;
          const respuesta = await pedirAutorizacion(err.lineas, err.rechazada ? err.message : null);
          if (!respuesta) return null;
          autorizacion = { ...respuesta, lineas: err.lineas };
        }
      }
    } finally {
      setBajoCosto(null);
    }
  }

  /** Líneas de la venta tal como se registran; la revisión previa manda las mismas. */
  function lineasVenta(): VentaPayload["venta"] {
    return items.map((item) => {
      // Precio tecleado a mano: se congela que fue manual y cuánto valía la línea sin
      // tocarla, para poder reportar los descuentos (quién los hizo ya va en `operador`).
      // Solo en esas líneas, igual que la tarifa: una venta normal no depende del campo.
      const manual =
        item.overridePrice !== undefined
          ? {
              precioManual: true,
              precioLista:
                Math.round(itemUnitPrice({ ...item, overridePrice: undefined }, priceMode, tarifa, fronterizo) * 100) / 100,
            }
          : {};
      if (item.type === "product") {
        return {
          type: "product" as const,
          product: item.product.documentId,
          service_rate: null,
          productName: item.product.productName,
          quantity: item.quantity,
          unitPrice: getPrice(item),
          totalLine: getPrice(item) * item.quantity,
          // Snapshots del costo y la tasa: el catálogo solo recuerda la última compra, así
          // que leerlos al exportar reescribía el pasado. `null` y nunca 0: un 0 se leería
          // como "costó cero". El costo es provisional: al descontar, el servidor lo cambia
          // por el de los lotes de los que salió (o el último de compra), si lo conoce.
          unitCost: item.product.priceMember ?? null,
          tax: itemImpuesto(item, fronterizo),
          ...manual,
          lotDocumentId: item.selectedLot?.documentId ?? null,
          lotNumber: item.selectedLot?.lotNumber ?? null,
          expirationDate: item.selectedLot?.expirationDate ?? null,
        };
      } else {
        return {
          type: "service" as const,
          product: null,
          service_rate: item.serviceRate.documentId,
          productName: item.serviceRate.medical_service?.name ?? "",
          quantity: item.quantity,
          unitPrice: getPrice(item),
          totalLine: getPrice(item) * item.quantity,
          // Sin `unitCost`: un servicio no tiene costo de proveedor, igual que no tiene lote.
          tax: itemImpuesto(item, fronterizo),
          ...manual,
        };
      }
    });
  }

  async function handleConfirm(
    method: MetodoPago,
    received: number,
    recibidoUSD: number | undefined,
    tipoCambioUsado: number,
    nota: string | undefined,
    montoTarjeta: number,
    montoTransfe: number
  ) {
    const cardBase = montoTarjeta;
    const cardSurcharge = conRecargo && cardBase > 0 ? cardBase * CARD_SURCHARGE_RATE : 0;
    const effectiveTotal = total + cardSurcharge;
    const cashNeeded = total - cardBase - montoTransfe;
    const noChangeMethod = method === "tarjeta" || method === "transfe";
    const change = noChangeMethod ? 0 : received - cashNeeded;
    const operador = getUser()?.username ?? "desconocido";

    // Importes que se persisten, cerrados en centavos. `subtotal` e `iva` ya vienen
    // cerrados de useCartTotals y el recargo se guarda como residuo, para que el registro
    // cumpla exacto total = subtotal + iva + recargoTarjeta.
    //
    // `managementFee` NO entra en esa suma: el fee va dentro del precio de cada línea, así
    // que ya está contado en subtotal + iva. Se guarda solo para poder reportarlo.
    const money = (n: number) => Math.round(n * 100) / 100;

    const totalCobrado = money(effectiveTotal);
    const recargoPersistido = money(totalCobrado - subtotal - iva);

    // 1. Registrar la venta PRIMERO. Si falla, abortar: no se descuenta inventario ni se imprime. [A5]
    let receiptId = 0;
    let ventaDocumentId = "";
    try {
      const created = await registrarVenta({
        fecha: new Date().toISOString(),
        subtotal,
        iva,
        total: totalCobrado,
        metodoPago: method,
        montoTarjeta: money(cardBase),
        montoTransferencia: money(montoTransfe),
        recargoTarjeta: recargoPersistido,
        recibido: received,
        cambio: change > 0 ? change : 0,
        recibidoUSD: recibidoUSD ?? 0,
        tipoCambioUsado,
        estado: "completada",
        operador,
        nota: nota || undefined,
        esMembresia: isMember,
        esProveedor: priceMode === "proveedor",
        managementFee,
        // El nombre se congela: si mañana renombran o borran la tarifa en Strapi, el historial
        // sigue diciendo con qué se cobró. Solo se manda en esas ventas, para que una venta
        // normal nunca dependa de que el backend tenga los campos.
        ...(tarifa ? { tarifaNombre: tarifa.nombre, aumentoTarifa } : {}),
        pharmacies: caja?.pharmacy?.documentId,
        venta: lineasVenta(),
      });
      if (!created) {
        toast.info("Venta no registrada: falta la autorización por precio abajo del costo.", {
          description: "Los productos siguen en el carrito y no se descontó inventario.",
        });
        return;
      }
      receiptId = created.id;
      ventaDocumentId = created.documentId;
    } catch (err) {
      console.error("Error al registrar venta:", err);
      toast.error("No se registró la venta. No se descontó inventario.", {
        description: err instanceof Error ? err.message : undefined,
      });
      return;
    }

    // 2. Descontar en el servidor: una transacción que resta el stock de la farmacia de la caja
    //    (la bodega en modo legacy) y sus lotes. Si falla queda en la cola y se reintenta; el
    //    backend no descuenta dos veces la misma venta.
    const stock = await runOrQueue("sale", ventaDocumentId, `Venta #${String(receiptId).padStart(5, "0")}`);
    if (!stock) {
      const aviso = avisoStockPendiente("sale", ventaDocumentId);
      toast[aviso.permanente ? "error" : "warning"](aviso.titulo, { description: aviso.descripcion, duration: 15000 });
    } else {
      const negativos = stock.warnings.filter((w) => w.code === "NEGATIVE_STOCK");
      if (negativos.length) {
        toast.warning("Stock en negativo en esta farmacia", {
          description: negativos.map((w) => w.message).join(" · "),
        });
      }
    }
    void flushPendingStock();
    onSaleComplete(items, stock?.levels);

    // Lotes de los que salió de verdad cada línea. Si el descuento quedó en la cola no hay
    // reparto, y el ticket imprime el lote elegido como antes.
    const dispensed = saleDispensed(stock);

    printReceipt({
      receiptId,
      operador,
      pharmacyName: caja?.pharmacy?.nombre,
      logoUrl: marca.logoTicketUrl,
      // Cada tarifa decide en Strapi si su nombre sale en el ticket.
      tarifaNombre: tarifa?.mostrarEnTicket ? tarifa.nombre : undefined,
      items: items.map((item, i) => ({
        productName: item.type === "product" ? item.product.productName : item.serviceRate.medical_service?.name ?? "",
        quantity: item.quantity,
        unitPrice: getPrice(item),
        totalLine: getPrice(item) * item.quantity,
        lotNumber: item.type === "product" ? item.selectedLot?.lotNumber : undefined,
        expirationDate: item.type === "product" ? item.selectedLot?.expirationDate : undefined,
        lots: dispensed?.[i] ?? undefined,
      })),
      subtotal,
      iva,
      total,
      ivaBreakdown,
      paymentMethod: method,
      received,
      change: change > 0 ? change : 0,
      isMember,
      membershipName,
      managementFee,

      cardSurcharge,
      montoTarjeta: cardBase,
      montoTransfe,
      recibidoUSD,
      tipoCambioUsado,
    });

    if (method !== "tarjeta" && method !== "transfe") refetchEfectivo();
    cerrarCobro();
    const cardCharge = method === "tarjeta" ? effectiveTotal : cardBase + cardSurcharge;
    setSaleResult({ paymentMethod: method, change: change > 0 ? change : 0, cardCharge });
  }

  return { abrirCobro, cerrarCobro, revisando, handleConfirm, bajoCosto, responderAutorizacion };
}
