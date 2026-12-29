"use client";

import { useState } from "react";
import { DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { ProductType } from "@/types/product";
import { useSearchProducts } from "@/api/searchProducts";
import { CostosProveedorTabla } from "@/components/admin/costos-proveedor-tabla";
import { LocalPurchaseItem, OpcionPrecioCatalogo } from "./types";
import {
  ETIQUETA_PRECIO_CATALOGO,
  comprasTotal,
  faltaMotivoBajoCosto,
  faltaOtroPrecio,
  precioMostradorFinal,
  preciosBajoCosto,
  itemCostoMasAlto,
  itemQuantity,
  itemTotalLine,
  opcionPrecio,
} from "./helpers";
import { fmtMoney, fmtNum, fmtPct } from "@/lib/format";
import { margenMostrador } from "@/lib/costos-proveedor";

interface ItemsStepProps {
  items: LocalPurchaseItem[];
  proveedorDocId: string;
  onAddProduct: (product: ProductType) => void;
  onChangeLoteCosto: (itemIdx: number, loteIdx: number, value: string) => void;
  onChangeCostoCatalogo: (idx: number, value: string) => void;
  onChangeOpcionPrecio: (idx: number, value: OpcionPrecioCatalogo) => void;
  onChangePrecioMostrador: (idx: number, value: string) => void;
  onChangeMotivoBajoCosto: (idx: number, value: string) => void;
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
  onAddProduct,
  onChangeLoteCosto,
  onChangeCostoCatalogo,
  onChangeOpcionPrecio,
  onChangePrecioMostrador,
  onChangeMotivoBajoCosto,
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
  const [search, setSearch] = useState("");
  const { results: searchResults, loading: searching } = useSearchProducts(search);

  const total = comprasTotal(items);

  function handleAdd(product: ProductType) {
    setSearch("");
    onAddProduct(product);
  }

  return (
    <>
      <div className="min-w-0 space-y-3">
        <div className="relative">
          <Input
            placeholder="Buscar producto por nombre o sal..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
          {search.trim() && (
            <div className="absolute z-10 left-0 right-0 top-full mt-1 rounded-lg border bg-background shadow-md max-h-48 overflow-y-auto">
              {/* Los resultados anteriores siguen a la vista mientras llega la
                  siguiente búsqueda: así el desplegable no parpadea al teclear. */}
              {searchResults.length === 0 && (
                <p className="px-3 py-2 text-sm text-muted-foreground">
                  {searching ? "Buscando…" : "Sin resultados"}
                </p>
              )}
              {searchResults.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="w-full min-w-0 px-3 py-2 text-left text-sm hover:bg-muted flex items-center justify-between gap-2"
                  onClick={() => handleAdd(p)}
                >
                  <span className="min-w-0 flex-1 truncate">{p.productName}</span>
                  <span className="text-xs text-muted-foreground shrink-0">
                    Stock: {p.stock_central}
                  </span>
                  <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">
            Busca y agrega productos a esta compra
          </p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {items.map((item, idx) => (
              <div key={idx} className="rounded-lg border px-3 py-2 space-y-2">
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
                  onMostrador={(v) => onChangePrecioMostrador(idx, v)}
                  onMotivo={(v) => onChangeMotivoBajoCosto(idx, v)}
                />
              </div>
            ))}
          </div>
        )}

        {total > 0 && (
          <div className="flex justify-end border-t pt-2">
            <span className="text-sm font-semibold">Total: ${fmtNum(total)}</span>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onBack}>Atrás</Button>
        <Button onClick={onNext} disabled={items.length === 0 || items.some(faltaOtroPrecio) || items.some(faltaMotivoBajoCosto)}>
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

/** Con qué precio queda el producto en el catálogo. Es también el de membresía, por eso se elige. */
function PrecioCatalogo({
  item,
  onOpcion,
  onOtro,
  onMostrador,
  onMotivo,
}: {
  item: LocalPurchaseItem;
  onOpcion: (value: OpcionPrecioCatalogo) => void;
  onOtro: (value: string) => void;
  onMostrador: (value: string) => void;
  onMotivo: (value: string) => void;
}) {
  const bajo = preciosBajoCosto(item);
  // El campo de mostrador sigue visible después de corregirlo, para poder ajustarlo.
  const verMostrador = bajo.mostrador || item.precioMostradorNuevo != null;
  const costo = itemCostoMasAlto(item);
  // Con el mismo precio (o sin costo capturado) "esta compra" no cambia nada: sobra la opción.
  const compraNoCambia = !!item.precioCatalogoActual && (costo === 0 || costo === item.precioCatalogoActual);
  const opcion = opcionPrecio(item);
  const elegida = compraNoCambia && opcion === "compra" ? "actual" : opcion;
  const margen = costo > 0 ? margenMostrador(item.precioVenta, costo) : null;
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
      {verMostrador && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Precio de mostrador s/IVA</span>
          <Input
            type="number"
            min={0}
            step={0.01}
            value={item.precioMostradorNuevo ?? ""}
            onChange={(e) => onMostrador(e.target.value)}
            placeholder={item.precioVenta != null ? item.precioVenta.toFixed(2) : "0.00"}
            aria-label="Nuevo precio de mostrador sin IVA"
            className="h-7 w-24 px-1 text-center text-sm"
          />
          <span className="text-muted-foreground">mínimo {fmtMoney(costo)}</span>
        </div>
      )}
      {(bajo.mostrador || bajo.miembro) && (
        <div role="alert" className="space-y-1 rounded border border-destructive/40 bg-destructive/5 p-2 text-xs">
          <p className="font-medium text-destructive">
            El costo de esta compra ({fmtMoney(costo)}) queda arriba del precio de{" "}
            {[bajo.mostrador && `mostrador (${fmtMoney(precioMostradorFinal(item) ?? 0)})`, bajo.miembro && "miembro"].filter(Boolean).join(" y ")}.
          </p>
          <p className="text-muted-foreground">Corrige el precio o escribe por qué se queda así.</p>
          <Input
            value={item.motivoBajoCosto ?? ""}
            onChange={(e) => onMotivo(e.target.value)}
            placeholder="Motivo (p. ej. promoción del proveedor, se ajusta el lunes)"
            aria-label="Motivo para dejar el precio abajo del costo"
            aria-invalid={faltaMotivoBajoCosto(item)}
            maxLength={300}
            className="h-7 text-xs"
          />
        </div>
      )}
    </div>
  );
}
