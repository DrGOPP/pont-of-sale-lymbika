"use client";

import { DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Loader2 } from "lucide-react";
import { ProveedorType } from "@/types/proveedor";
import { LocalPurchaseItem } from "./types";
import { ETIQUETA_PRECIO_CATALOGO, cambiaPrecioCatalogo, itemCostoParaCatalogo, itemQuantity, itemTotalLine, nuevoPrecioMostrador, quedaAbajoDelCosto } from "./helpers";
import { fmtMoney, fmtNum } from "@/lib/format";

interface ConfirmStepProps {
  selectedProveedor: ProveedorType | null;
  destinoNombre: string;
  file: File | null;
  notas: string;
  items: LocalPurchaseItem[];
  total: number;
  loading: boolean;
  error: string | null;
  /** Casillas de Strapi que le faltan al rol para completar la compra; con alguna, no se confirma. */
  permisosFaltantes: string[];
  onConfirm: () => void;
  onBack: () => void;
}


export function ConfirmStep({
  selectedProveedor,
  destinoNombre,
  file,
  notas,
  items,
  total,
  loading,
  error,
  permisosFaltantes,
  onConfirm,
  onBack,
}: ConfirmStepProps) {
  return (
    <>
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Proveedor</span>
            <p className="font-medium">{selectedProveedor?.name ?? "Sin especificar"}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Entra a</span>
            <p className="font-medium">{destinoNombre}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Factura</span>
            <p className="font-medium">{file ? file.name : "Sin adjunto"}</p>
          </div>
          {notas && (
            <div className="col-span-2">
              <span className="text-muted-foreground">Notas</span>
              <p className="font-medium">{notas}</p>
            </div>
          )}
        </div>

        <div className="divide-y rounded-lg border text-sm max-h-56 overflow-y-auto">
          {items.map((item, i) => (
            <div key={i} className="px-3 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate flex-1 font-medium">{item.productName}</span>
                <Badge variant="outline" className="text-xs shrink-0">x{itemQuantity(item)}</Badge>
                {item.iva && item.iva !== "exento" && (
                  <Badge variant="secondary" className="text-xs shrink-0">
                    IVA {item.iva === "iva8" ? "8%" : "16%"}
                  </Badge>
                )}
                {itemTotalLine(item) > 0 && (
                  <span className="text-xs text-muted-foreground shrink-0 w-20 text-right">
                    ${fmtNum(itemTotalLine(item))}
                  </span>
                )}
              </div>
              <ul className="pl-3 text-xs text-muted-foreground space-y-0.5">
                {item.lotes.map((lote, li) => (
                  <li key={li}>
                    {lote.numeroLote.trim() ? `Lote ${lote.numeroLote.trim()}` : "Sin lote"} · x{lote.cantidad}
                    {lote.costoUnitario > 0 ? ` · $${fmtNum(lote.costoUnitario)} c/u` : ""}
                    {lote.fechaCaducidad ? ` · Cad: ${lote.fechaCaducidad}` : ""}
                  </li>
                ))}
              </ul>
              {/* También es lo que paga el cliente con membresía: el cambio se ve antes de guardar. */}
              <p className={`pl-3 text-xs ${cambiaPrecioCatalogo(item) ? "font-medium" : "text-muted-foreground"}`}>
                {ETIQUETA_PRECIO_CATALOGO}:{" "}
                {cambiaPrecioCatalogo(item)
                  ? `${item.precioCatalogoActual ? fmtMoney(item.precioCatalogoActual) : "sin precio"} → ${fmtMoney(itemCostoParaCatalogo(item))}`
                  : item.precioCatalogoActual
                    ? `${fmtMoney(item.precioCatalogoActual)} (sin cambio)`
                    : "sin precio"}
              </p>
              {nuevoPrecioMostrador(item) !== undefined && (
                <p className="pl-3 text-xs font-medium">
                  Precio de mostrador s/IVA: {item.precioVenta ? fmtMoney(item.precioVenta) : "sin precio"} →{" "}
                  {fmtMoney(nuevoPrecioMostrador(item)!)}
                </p>
              )}
              {quedaAbajoDelCosto(item) && (
                <p className="pl-3 text-xs text-amber-700">Mostrador abajo del costo. Motivo: {item.motivoBajoPrecio?.trim()}</p>
              )}
            </div>
          ))}
        </div>

        {total > 0 && (
          <div className="flex justify-end border-t pt-2">
            <span className="text-sm font-semibold">Total: ${fmtNum(total)}</span>
          </div>
        )}
      </div>

      {permisosFaltantes.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>Tu rol no tiene todos los permisos para registrar la compra completa:</p>
            <ul className="mt-1 list-disc pl-5">
              {permisosFaltantes.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="mt-1">
              Pide que los activen en Strapi (Settings → Users &amp; Permissions → Roles). No se guardó nada.
            </p>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <DialogFooter>
        <Button variant="outline" onClick={onBack} disabled={loading}>
          Atrás
        </Button>
        <Button onClick={onConfirm} disabled={loading || permisosFaltantes.length > 0}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Confirmar compra
        </Button>
      </DialogFooter>
    </>
  );
}
