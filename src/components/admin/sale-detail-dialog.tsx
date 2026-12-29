"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Printer, RotateCcw, NotebookPen, BadgePercent, FileText, Building2, Tags } from "lucide-react";
import { VentaItemType, VentaType } from "@/types/venta";
import { lineLots, lotPortionLabel } from "@/lib/venta-lotes";
import { printReceipt } from "@/lib/print-receipt";
import { useMembershipName } from "@/api/getSiteConfig";
import { ventaCardCharged, ventaCardSurcharge } from "@/lib/checkout-math";
import { PagoBadges } from "@/components/admin/pago-badges";
import { feeSumaAlTotal } from "@/lib/tax";
import { MANAGEMENT_FEE_RATE } from "@/lib/pricing";
import { ReturnDialog } from "@/components/admin/return-dialog";
import { InvoiceFromSaleDialog } from "@/components/admin/invoice-from-sale-dialog";
import { fmtMoney } from "@/lib/format";
import { resolveMarca } from "@/lib/marca";
import { tarifaDeVenta } from "@/lib/tarifas";
import { permisoApi, usePermisos } from "@/lib/permisos-context";

interface SaleDetailDialogProps {
  venta: VentaType | null;
  open: boolean;
  onClose: () => void;
  onReturnComplete?: (returnedItems: { productId: number; quantity: number }[]) => void;
}

/**
 * Lotes de la línea, uno por renglón. Sin reparto del servidor solo se conoce el lote que eligió
 * el cajero, y se marca así porque pudo haberse completado con otros.
 */
function lotLines(item: VentaItemType): { text: string; lotDocumentId: string | null }[] {
  const { lots, exact } = lineLots(item);
  if (!exact) {
    return [
      item.lotNumber
        ? { text: `${lotPortionLabel(lots[0], false)} (elegido al cobrar)`, lotDocumentId: lots[0].lotDocumentId }
        : { text: "Sin lote registrado", lotDocumentId: null },
    ];
  }
  return lots.map((l) => ({ text: lotPortionLabel(l, lots.length > 1), lotDocumentId: l.lotDocumentId }));
}

export function SaleDetailDialog({ venta, open, onClose, onReturnComplete }: SaleDetailDialogProps) {
  // Solo los botones que el rol puede completar. Devolver crea la devolución, regresa el stock
  // y, si se devuelve todo, marca la venta como cancelada: pide los tres permisos.
  const { puede } = usePermisos();
  const puedeFacturar = puede(permisoApi("factura", "create"));
  const puedeDevolver =
    puede(permisoApi("devolucion-pos", "create")) &&
    puede(permisoApi("pos-stock", "saleReturn")) &&
    puede(permisoApi("venta-pos", "update"));
  const [returnOpen, setReturnOpen] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const membershipName = useMembershipName();

  if (!venta) return null;

  const fecha = new Date(venta.fecha);
  // Sin fallback inventado: `venta.total / 1.08` asumía que toda venta vieja fue 8%
  // gravada, lo cual nunca fue cierto y con tasas mixtas es peor.
  const subtotal = venta.subtotal ?? venta.total;
  const iva = venta.iva ?? 0;
  // Lo que se descontó (o se subió) tecleando precios a mano: precio de lista menos lo cobrado.
  const ajusteManual = (venta.venta ?? []).reduce(
    (sum, l) => (l.precioManual && l.precioLista != null ? sum + (l.precioLista - l.unitPrice) * l.quantity : sum),
    0
  );

  // El recargo se lee del guardado (tasa vigente el día de la venta), no se re-deriva.
  const cardSurcharge = ventaCardSurcharge(venta);
  const managementFee = venta.managementFee ?? 0;
  const tarifaExtra = tarifaDeVenta(venta);
  const cardBase =
    venta.metodoPago === "tarjeta" || venta.metodoPago === "mixto"
      ? ventaCardCharged(venta) - cardSurcharge
      : 0;
  const baseTotal = venta.total - cardSurcharge;
  const feeEsCargo = feeSumaAlTotal(subtotal, iva, baseTotal, managementFee);
  const transfeBase =
    venta.metodoPago === "transfe"
      ? venta.total
      : venta.metodoPago === "mixto"
        ? venta.montoTransferencia ?? 0
        : 0;

  function handleReprint() {
    printReceipt({
      receiptId: venta!.id,
      operador: venta!.operador ?? "",
      pharmacyName: venta!.pharmacies?.[0]?.nombre,
      // El de la farmacia de la venta, no el de la caja abierta en esta computadora.
      logoUrl: resolveMarca(venta!.pharmacies?.[0]?.marca).logoTicketUrl,
      items: venta!.venta.map((item) => ({
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        totalLine: item.totalLine,
        // Sin esto la reimpresión salía sin lote. Con reparto del servidor imprime los lotes reales.
        lotNumber: item.lotNumber,
        expirationDate: item.expirationDate,
        lots: item.type === "product" && lineLots(item).exact ? lineLots(item).lots : undefined,
      })),
      subtotal,
      iva,
      total: baseTotal,
      paymentMethod: venta!.metodoPago,
      received: venta!.recibido,
      change: venta!.cambio,
      fecha: venta!.fecha,
      isMember: venta!.esMembresia ?? false,
      membershipName,
      managementFee,
      cardSurcharge,
      montoTarjeta: cardBase,
      montoTransfe: transfeBase,
      recibidoUSD: venta!.recibidoUSD,
      tipoCambioUsado: venta!.tipoCambioUsado,
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="sm:max-w-lg flex flex-col max-h-[90vh]" aria-describedby={undefined}>
          <DialogHeader className="shrink-0">
            <DialogTitle>
              Detalle de venta{" "}
              <span className="text-muted-foreground font-normal">
                #{String(venta.id).padStart(5, "0")}
              </span>
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
            {/* Info */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-muted-foreground">Fecha</span>
                <p className="font-medium">
                  {fecha.toLocaleDateString("es-MX")} - {fecha.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Método de pago</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  <PagoBadges venta={venta} />
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Estado</span>
                <p>
                  <Badge variant={venta.estado === "completada" ? "default" : "destructive"}>
                    {venta.estado}
                  </Badge>
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Operador</span>
                <p className="font-medium">{venta.operador ?? "—"}</p>
              </div>
              {venta.pharmacies?.[0] && (
                <div>
                  <span className="text-muted-foreground">Sucursal</span>
                  <p className="font-medium">{venta.pharmacies[0].nombre}</p>
                </div>
              )}
              {venta.esMembresia && (
                <div className="col-span-2 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
                  <BadgePercent className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium">Venta con {membershipName}</span>
                </div>
              )}
              {venta.esProveedor && (
                <div className="col-span-2 flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-indigo-700">
                  <Building2 className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium">Venta a precio de proveedor</span>
                </div>
              )}
              {tarifaExtra && (
                <div className="col-span-2 flex items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-teal-700">
                  <Tags className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium">Venta con {tarifaExtra.nombre}</span>
                </div>
              )}
              {venta.metodoPago === "mixto" && cardBase > 0 && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Cobro en terminal</span>
                  <p className="font-medium">{fmtMoney(cardBase + cardSurcharge)}</p>
                </div>
              )}
              {(venta.metodoPago === "transfe" || (venta.metodoPago === "mixto" && transfeBase > 0)) && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Transferencia</span>
                  <p className="font-medium">{fmtMoney(transfeBase)}</p>
                </div>
              )}
              {(venta.metodoPago === "efectivo" || venta.metodoPago === "mixto") && (
                <>
                  <div>
                    <span className="text-muted-foreground">Recibido en efectivo</span>
                    <p className="font-medium">{fmtMoney(venta.recibido)} MXN</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Cambio</span>
                    <p className="font-medium">{fmtMoney(venta.cambio)}</p>
                  </div>
                  {(venta.recibidoUSD ?? 0) > 0 && (
                    <div className="col-span-2 rounded-md bg-muted px-3 py-2 text-sm">
                      <p className="mb-1 text-xs font-medium text-muted-foreground">Desglose del pago</p>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">En pesos</span>
                        <span>{fmtMoney(venta.recibido - venta.recibidoUSD * (venta.tipoCambioUsado ?? 1))} MXN</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">En dólares</span>
                        <span className="text-green-700">{fmtMoney(venta.recibidoUSD)} USD</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Tipo de cambio</span>
                        <span>{fmtMoney(venta.tipoCambioUsado ?? 0)}</span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {venta.autorizacionCosto && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <p className="font-medium">Abajo del costo, autorizó {venta.autorizacionCosto.usuario}</p>
                <p>Motivo: {venta.autorizacionCosto.motivo}</p>
                {venta.autorizacionCosto.lineas.map((l, i) => (
                  <p key={i} className="text-xs">
                    {l.producto}: precio sin IVA {fmtMoney(l.precio)}, costo {fmtMoney(l.costo)}
                  </p>
                ))}
              </div>
            )}

            {/* Nota */}
            {venta.nota && (
              <div className="flex gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <NotebookPen className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="text-muted-foreground">{venta.nota}</p>
              </div>
            )}

            {/* Items table */}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-center">Cant</TableHead>
                  <TableHead className="text-right">P.U.</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {venta.venta?.map((item, i) => (
                  <TableRow key={i}>
                    <TableCell className="max-w-48">
                      <p className="truncate">{item.productName}</p>
                      {item.precioManual && (
                        <p className="truncate text-xs text-amber-600" title="Precio tecleado a mano en el carrito">
                          Precio manual
                          {item.precioLista != null && ` · lista ${fmtMoney(item.precioLista)}`}
                        </p>
                      )}
                      {item.type === "product" &&
                        lotLines(item).map((l, j) =>
                          l.lotDocumentId ? (
                            <Link
                              key={j}
                              href={`/admin/lotes?lote=${encodeURIComponent(l.lotDocumentId)}`}
                              className="block truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                              title="Ver en qué otras ventas salió este lote"
                            >
                              {l.text}
                            </Link>
                          ) : (
                            <p key={j} className="truncate text-xs text-muted-foreground">{l.text}</p>
                          )
                        )}
                    </TableCell>
                    <TableCell className="text-center">{item.quantity}</TableCell>
                    <TableCell className="text-right">{fmtMoney(item.unitPrice)}</TableCell>
                    <TableCell className="text-right">{fmtMoney(item.totalLine)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Totals */}
          <div className="shrink-0 space-y-1 border-t pt-3 text-sm">
            {Math.abs(ajusteManual) >= 0.01 && (
              <div className="flex justify-between text-amber-600">
                <span>{ajusteManual > 0 ? "Descuento manual" : "Aumento manual"}</span>
                <span>{fmtMoney(-ajusteManual)}</span>
              </div>
            )}
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span>{fmtMoney(subtotal)}</span>
            </div>
            {iva > 0 && (
              <div className="flex justify-between text-muted-foreground">
                {/* Agregado, sin tasa: el impuesto por línea no se persiste. */}
                <span>IVA incluido</span>
                <span>{fmtMoney(iva)}</span>
              </div>
            )}
            {managementFee > 0 && (
              // El fee de una venta nueva ya viene dentro del precio de cada línea; el de una
              // venta vieja se cobraba aparte. La etiqueta refleja cuál es cada caso.
              <div className="flex justify-between text-indigo-700">
                <span>
                  {feeEsCargo ? "" : "Incluye "}management fee ({MANAGEMENT_FEE_RATE * 100}%)
                </span>
                <span>{feeEsCargo ? "+" : ""}{fmtMoney(managementFee)}</span>
              </div>
            )}
            {tarifaExtra && tarifaExtra.aumento > 0 && (
              // Solo aquí: el ticket del cliente no lo menciona. Ya está dentro del total.
              <div className="flex justify-between text-teal-700">
                <span>Incluye aumento de {tarifaExtra.nombre}</span>
                <span>{fmtMoney(tarifaExtra.aumento)}</span>
              </div>
            )}
            {cardSurcharge > 0 && (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal {membershipName}</span>
                  <span>{fmtMoney(baseTotal)}</span>
                </div>
                {venta.metodoPago === "mixto" && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Porción en tarjeta</span>
                    <span>{fmtMoney(cardBase)}</span>
                  </div>
                )}
                <div className="flex justify-between text-muted-foreground">
                  <span>Cargo tarjeta (3%)</span>
                  <span>+{fmtMoney(cardSurcharge)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-base font-bold">
              <span>Total</span>
              <span>{fmtMoney(venta.total)}</span>
            </div>
          </div>

          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={handleReprint}>
              <Printer className="h-4 w-4" />
              Reimprimir
            </Button>
            {puedeFacturar && (
              <Button variant="default" onClick={() => setInvoiceOpen(true)}>
                <FileText className="h-4 w-4" />
                Generar factura
              </Button>
            )}
            {venta.estado === "completada" && puedeDevolver && (
              <Button variant="destructive" onClick={() => setReturnOpen(true)}>
                <RotateCcw className="h-4 w-4" />
                Devolver
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <InvoiceFromSaleDialog
        venta={venta}
        open={invoiceOpen}
        onClose={() => setInvoiceOpen(false)}
      />

      <ReturnDialog
        venta={venta}
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        onReturnComplete={(items) => {
          onReturnComplete?.(items);
          setReturnOpen(false);
        }}
      />
    </>
  );
}