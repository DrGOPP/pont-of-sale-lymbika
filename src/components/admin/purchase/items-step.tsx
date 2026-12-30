"use client";

import { useEffect, useRef } from "react";
import { DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { ProductType } from "@/types/product";
import { CostosProveedorTabla } from "@/components/admin/costos-proveedor-tabla";
import { BuscarProducto } from "./buscar-producto";
import { PendientesFactura } from "./pendientes-factura";
import { FacturaCargada, LocalPurchaseItem, OpcionPrecioCatalogo, PendienteFactura } from "./types";
import {
  ETIQUETA_PRECIO_CATALOGO,
  comprasTotal,
  costoSuperaMostrador,
  diferenciaConFactura,
  faltaOtroPrecio,
  faltaResolverMostrador,
  precioMostradorFinal,
  quedaAbajoDelCosto,
  itemCostoMasAlto,
  itemQuantity,
  itemTotalLine,
  ivaToImpuestoProducto,
  opcionPrecio,
} from "./helpers";
import { fmtMoney, fmtNum, fmtPct } from "@/lib/format";
import { margenMostrador } from "@/lib/costos-proveedor";

interface ItemsStepProps {
  items: LocalPurchaseItem[];
  proveedorDocId: string;
  factura: FacturaCargada | null;
  pendientes: PendienteFactura[];
  /** Producto probable por id de renglón pendiente. */
  sugerencias: Record<string, ProductType>;
  onAsignarPendiente: (pendiente: PendienteFactura, product: ProductType) => void;
  onOmitirPendiente: (pendiente: PendienteFactura) => void;
  /** Regresa a pendientes los renglones de la factura que se relacionaron con otro producto. */
  onNoEsProducto: (idx: number) => void;
  onAddProduct: (product: ProductType, escaneado: boolean) => void;
  onChangeLoteCosto: (itemIdx: number, loteIdx: number, value: string) => void;
  onChangeCostoCatalogo: (idx: number, value: string) => void;
  onChangeOpcionPrecio: (idx: number, value: OpcionPrecioCatalogo) => void;
  onChangePrecioVenta: (idx: number, value: string) => void;
  onChangeMotivo: (idx: number, value: string) => void;
  onChangeIva: (idx: number, value: "iva8" | "iva16" | "exento") => void;
  onAddLote: (idx: number) => void;
  onRemoveLote: (itemIdx: number, loteIdx: number) => void;
  onChangeLoteNumero: (itemIdx: number, loteIdx: number, value: string) => void;
  onChangeLoteCantidad: (itemIdx: number, loteIdx: number, value: string) => void;
  onChangeLoteCaducidad: (itemIdx: number, loteIdx: number, value: string) => void;
  onRemoveItem: (idx: number) => void;
  onNext: () => void;
  onBack: () => void;
}


// Rejilla del renglon de lote. Las etiquetas salen una vez arriba en vez de repetirse
// en cada renglon, asi las columnas aliñan y los precios se comparan de un vistazo.
const LOTE_COLS = "grid grid-cols-[3rem_5rem_minmax(0,1fr)_8rem_1.25rem] items-center gap-1.5";

const IVA_OPTIONS = [
  { value: "exento", label: "Ex" },
  { value: "iva8", label: "8%" },
  { value: "iva16", label: "16%" },
] as const;

export function ItemsStep({
  items,
  proveedorDocId,
  factura,
  pendientes,
  sugerencias,
  onAsignarPendiente,
  onOmitirPendiente,
  onNoEsProducto,
  onAddProduct,
  onChangeLoteCosto,
  onChangeCostoCatalogo,
  onChangeOpcionPrecio,
  onChangePrecioVenta,
  onChangeMotivo,
  onChangeIva,
  onAddLote,
  onRemoveLote,
  onChangeLoteNumero,
  onChangeLoteCantidad,
  onChangeLoteCaducidad,
  onRemoveItem,
  onNext,
  onBack,
}: ItemsStepProps) {
  const total = comprasTotal(items);
  const diferencia = factura ? diferenciaConFactura(items, factura.total) : null;

  // El producto nuevo entra al final: sin esto quedaba fuera de la vista en compras largas.
  const listaRef = useRef<HTMLDivElement>(null);
  const cuantos = useRef(items.length);
  useEffect(() => {
    if (items.length > cuantos.current) listaRef.current?.scrollTo({ top: listaRef.current.scrollHeight });
    cuantos.current = items.length;
  }, [items.length]);

  return (
    <>
      <div className="min-w-0 space-y-3">
        <PendientesFactura pendientes={pendientes} sugerencias={sugerencias} onAsignar={onAsignarPendiente} onOmitir={onOmitirPendiente} />
        <BuscarProducto
          autoFocus
          placeholder="Escanea el código o busca por nombre o sal..."
          onElegir={onAddProduct}
        />

        {items.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">
            Busca y agrega productos a esta compra
          </p>
        ) : (
          <div ref={listaRef} className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {items.map((item, idx) => (
              <div key={item.product} className="rounded-lg border px-3 py-2 space-y-2">
                {/* Nombre + total + eliminar */}
                <div className="flex items-center gap-2 min-w-0">
                  <p
                    title={item.productName}
                    className="min-w-0 flex-1 truncate text-sm font-medium"
                  >
                    {item.productName}
                  </p>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    x{itemQuantity(item)}
                    {itemTotalLine(item) > 0 && ` · $${fmtNum(itemTotalLine(item))}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(idx)}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {item.lotes.some((l) => l.concepto) && (
                  <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground">
                    <span className="min-w-0 break-words">
                      En la factura: {[...new Set(item.lotes.flatMap((l) => (l.concepto ? [l.concepto.descripcion] : [])))].join(" · ")}
                    </span>
                    <button type="button" className="shrink-0 text-primary hover:underline" onClick={() => onNoEsProducto(idx)}>
                      No es este
                    </button>
                  </div>
                )}

                {/* IVA (por producto: es su tasa fiscal, no la del lote) */}
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">IVA</span>
                    <div className="flex rounded border overflow-hidden text-xs">
                      {IVA_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onChangeIva(idx, opt.value)}
                          className={`px-2 py-0.5 border-r last:border-r-0 ${
                            (item.iva ?? "exento") === opt.value
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-muted"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {item.ivaDeFactura && ivaToImpuestoProducto(item.iva) !== item.impuestoActual && (
                    <span className="text-xs text-amber-700">
                      Es la tasa de la factura; el catálogo tiene otra y no se cambia. Toca la tasa para cambiarla también ahí.
                    </span>
                  )}
                </div>

                {/* Lotes (renglones) */}
                <div className="space-y-1 border-t pt-2">
                  <div className={`${LOTE_COLS} text-[11px] text-muted-foreground`}>
                    <span>Cant</span>
                    <span title="Lo que te cobra el proveedor por pieza, sin IVA">Costo</span>
                    <span>Lote</span>
                    <span>Caduca</span>
                    <span />
                  </div>
                  {item.lotes.map((lote, li) => (
                    <div key={li} className={LOTE_COLS}>
                      <Input
                        type="number"
                        min={1}
                        value={lote.cantidad}
                        onChange={(e) => onChangeLoteCantidad(idx, li, e.target.value)}
                        className="h-7 px-1 text-center text-sm"
                      />
                      <Input
                        type="number"
                        min={0}
                        step={0.01}
                        value={lote.costoUnitario === 0 ? "" : lote.costoUnitario}
                        onChange={(e) => onChangeLoteCosto(idx, li, e.target.value)}
                        placeholder="0.00"
                        className="h-7 px-1 text-center text-sm"
                      />
                      <Input
                        value={lote.numeroLote}
                        onChange={(e) => onChangeLoteNumero(idx, li, e.target.value)}
                        placeholder="Nº lote"
                        className="h-7 px-2 text-sm"
                      />
                      <Input
                        type="date"
                        value={lote.fechaCaducidad ?? ""}
                        onChange={(e) => onChangeLoteCaducidad(idx, li, e.target.value)}
                        className="h-7 px-1 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveLote(idx, li)}
                        title="Quitar lote"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => onAddLote(idx)}
                    className="flex items-center gap-1 pt-0.5 text-xs text-primary hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar lote
                  </button>
                </div>

                <ComparacionProveedores item={item} proveedorDocId={proveedorDocId} />
                <PrecioCatalogo
                  item={item}
                  onOpcion={(v) => onChangeOpcionPrecio(idx, v)}
                  onOtro={(v) => onChangeCostoCatalogo(idx, v)}
                />
                {costoSuperaMostrador(item) && (
                  <MostradorAbajoDelCosto
                    item={item}
                    onPrecio={(v) => onChangePrecioVenta(idx, v)}
                    onMotivo={(v) => onChangeMotivo(idx, v)}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {(total > 0 || factura) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
            {factura ? (
              <span className={diferencia === null ? "text-muted-foreground" : "text-amber-700"}>
                Factura: {fmtMoney(factura.total)}
                {diferencia === null
                  ? " · cuadra"
                  : ` · ${diferencia < 0 ? "faltan" : "sobran"} ${fmtMoney(Math.abs(diferencia))}`}
                {diferencia !== null && factura.otrosImpuestos && " (la factura trae IEPS, que aquí no se captura)"}
              </span>
            ) : (
              <span />
            )}
            <span className="font-semibold">Total: ${fmtNum(total)}</span>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onBack}>Atrás</Button>
        <Button onClick={onNext} disabled={items.length === 0 || pendientes.length > 0 || items.some((i) => faltaOtroPrecio(i) || faltaResolverMostrador(i))}>
          Siguiente
        </Button>
      </DialogFooter>
    </>
  );
}

/** Último costo de cada proveedor, para ver si conviene comprarle a este. */
function ComparacionProveedores({ item, proveedorDocId }: { item: LocalPurchaseItem; proveedorDocId: string }) {
  const costos = item.costosProveedor;
  return (
    <div className="border-t pt-2">
      {costos === undefined ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Buscando costos de otros proveedores…
        </p>
      ) : costos === null ? (
        <p className="text-xs text-amber-700">
          No se pudieron cargar los costos por proveedor. Puedes seguir con la compra.
        </p>
      ) : costos.length === 0 ? (
        <p className="text-xs text-muted-foreground">Sin compras anteriores para comparar.</p>
      ) : (
        <CostosProveedorTabla costos={costos} precioVenta={item.precioVenta} proveedorActual={proveedorDocId} />
      )}
    </div>
  );
}

/** El costo rebasó el precio de mostrador: se corrige aquí o se anota por qué se deja así. */
function MostradorAbajoDelCosto({
  item,
  onPrecio,
  onMotivo,
}: {
  item: LocalPurchaseItem;
  onPrecio: (value: string) => void;
  onMotivo: (value: string) => void;
}) {
  const pendiente = quedaAbajoDelCosto(item);
  return (
    <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <p>
        {item.precioVenta
          ? `El precio de mostrador (${fmtMoney(item.precioVenta)} sin IVA) queda abajo del costo (${fmtMoney(itemCostoMasAlto(item))}).`
          : "El producto no tiene precio de mostrador."}{" "}
        Corrige el precio o anota el motivo para continuar.
      </p>
      <label className="flex items-center gap-2">
        <span title="Cambia el precio en todas las sucursales y en la tienda en línea">Nuevo precio de mostrador sin IVA</span>
        <Input
          type="number"
          min={0}
          step={0.01}
          value={item.precioVentaNuevo ?? ""}
          onChange={(e) => onPrecio(e.target.value)}
          placeholder="0.00"
          className="h-7 w-24 bg-background px-1 text-center text-sm"
        />
      </label>
      {pendiente && (
        <Input
          value={item.motivoBajoPrecio ?? ""}
          onChange={(e) => onMotivo(e.target.value)}
          placeholder="O motivo para dejarlo abajo del costo"
          aria-label="Motivo para dejar el precio abajo del costo"
          maxLength={250}
          className="h-7 bg-background px-2 text-sm"
        />
      )}
    </div>
  );
}

/** Con qué precio queda el producto en el catálogo. Es también el de membresía, por eso se elige. */
function PrecioCatalogo({
  item,
  onOpcion,
  onOtro,
}: {
  item: LocalPurchaseItem;
  onOpcion: (value: OpcionPrecioCatalogo) => void;
  onOtro: (value: string) => void;
}) {
  const costo = itemCostoMasAlto(item);
  // Con el mismo precio (o sin costo capturado) "esta compra" no cambia nada: sobra la opción.
  const compraNoCambia = !!item.precioCatalogoActual && (costo === 0 || costo === item.precioCatalogoActual);
  const opcion = opcionPrecio(item);
  const elegida = compraNoCambia && opcion === "compra" ? "actual" : opcion;
  const margen = costo > 0 ? margenMostrador(precioMostradorFinal(item), costo) : null;
  const opciones: { value: OpcionPrecioCatalogo; label: string }[] = [
    // Sin precio en el catálogo no hay nada que mantener.
    ...(item.precioCatalogoActual
      ? [{ value: "actual" as const, label: `Mantener ${fmtMoney(item.precioCatalogoActual)}` }]
      : []),
    ...(compraNoCambia ? [] : [{ value: "compra" as const, label: `Esta compra ${fmtMoney(costo)}` }]),
    { value: "otro", label: "Otro" },
  ];

  return (
    <div className="space-y-1 border-t pt-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span
          className="text-muted-foreground"
          title="Lo que paga el cliente con membresía, y la base de la tarifa de proveedor. El precio de mostrador no cambia."
        >
          {ETIQUETA_PRECIO_CATALOGO}
        </span>
        <div className="flex overflow-hidden rounded border">
          {opciones.map((op) => (
            <button
              key={op.value}
              type="button"
              aria-pressed={elegida === op.value}
              onClick={() => onOpcion(op.value)}
              className={`border-r px-2 py-0.5 last:border-r-0 ${
                elegida === op.value ? "bg-primary text-primary-foreground" : "hover:bg-muted"
              }`}
            >
              {op.label}
            </button>
          ))}
        </div>
        {elegida === "otro" && (
          <Input
            type="number"
            min={0}
            step={0.01}
            value={item.costoCatalogo ?? ""}
            onChange={(e) => onOtro(e.target.value)}
            placeholder="0.00"
            aria-label={`Otro ${ETIQUETA_PRECIO_CATALOGO}`}
            aria-invalid={faltaOtroPrecio(item)}
            className="h-7 w-20 px-1 text-center text-sm"
          />
        )}
      </div>
      {margen !== null && (
        <p className={`text-xs ${margen < 0 ? "text-destructive" : "text-muted-foreground"}`}>
          Margen de esta compra en mostrador: {fmtPct(margen)}
        </p>
      )}
    </div>
  );
}
