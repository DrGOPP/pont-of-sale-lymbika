"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ProductType } from "@/types/product";
import { fmtMoney } from "@/lib/format";
import { BuscarProducto } from "./buscar-producto";
import { PendienteFactura } from "./types";

interface PendientesFacturaProps {
  pendientes: PendienteFactura[];
  sugerencias: Record<string, ProductType>;
  onAsignar: (pendiente: PendienteFactura, product: ProductType) => void;
  onOmitir: (pendiente: PendienteFactura) => void;
}

/**
 * Renglones de la factura sin producto. Se sugiere uno, pero lo confirma la persona: entre presentaciones cambia
 * solo una cifra (o la marca del genérico), y equivocarse mete el inventario y el costo a otro producto.
 */
export function PendientesFactura({ pendientes, sugerencias, onAsignar, onOmitir }: PendientesFacturaProps) {
  const [abierto, setAbierto] = useState<string | null>(null);
  if (pendientes.length === 0) return null;

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-900">
      <p className="px-3 py-2 font-medium">
        {pendientes.length === 1 ? "Falta 1 renglón" : `Faltan ${pendientes.length} renglones`} de la factura por relacionar
      </p>
      <ul className="max-h-72 divide-y divide-amber-200 overflow-y-auto border-t border-amber-200">
        {pendientes.map((p) => (
          <li key={p.id} className="space-y-1.5 px-3 py-2">
            <p className="break-words">{p.descripcion}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs">
                {p.cantidad} × {fmtMoney(p.costoUnitario)}
                {!Number.isInteger(p.cantidad) && " · trae fracción: revisa la cantidad al agregarlo"}
              </span>
              <span className="flex gap-1.5">
                <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => onOmitir(p)}>
                  Omitir
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 bg-background"
                  aria-expanded={abierto === p.id}
                  onClick={() => setAbierto(abierto === p.id ? null : p.id)}
                >
                  Elegir producto
                </Button>
              </span>
            </div>
            {sugerencias[p.id] && abierto !== p.id && (
              <div className="flex items-center justify-between gap-2 rounded-md bg-background px-2 py-1.5 text-foreground">
                <span className="min-w-0 break-words text-xs">¿Es {sugerencias[p.id].productName}?</span>
                <Button type="button" size="sm" className="h-7 shrink-0" onClick={() => onAsignar(p, sugerencias[p.id])}>
                  Sí, es este
                </Button>
              </div>
            )}
            {abierto === p.id && (
              // Altura para que la lista de resultados quepa dentro de esta zona con scroll.
              <div className="min-h-56 text-foreground">
                <BuscarProducto
                  autoFocus
                  inicial={p.descripcion.split(" ")[0]}
                  placeholder="Nombre, sal o código de barras..."
                  onElegir={(product) => onAsignar(p, product)}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
