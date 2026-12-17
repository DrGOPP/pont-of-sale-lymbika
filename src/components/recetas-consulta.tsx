"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getRecetasPendientes, type RecetaConsulta } from "@/api/recetasConsulta";
import { ForbiddenError } from "@/lib/auth";

// Cada minuto: el doctor manda la receta al terminar la consulta y el paciente llega en minutos.
const CADA_MS = 60_000;

/**
 * Botón «Recetas» de la pantalla de venta: las recetas que los doctores
 * mandaron a esta farmacia desde su consultorio, por surtir. Solo sale si hay
 * alguna. Sin el permiso en Strapi (403) se queda oculto y no molesta.
 */
export function RecetasConsulta({
  pharmacyDocId,
  onCargar,
}: {
  pharmacyDocId: string | null;
  /** Mete la receta al carrito activo. */
  onCargar: (receta: RecetaConsulta) => void;
}) {
  const [recetas, setRecetas] = useState<RecetaConsulta[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [sinPermiso, setSinPermiso] = useState(false);

  const traer = useCallback(async () => {
    if (!pharmacyDocId || sinPermiso) return;
    setCargando(true);
    try {
      setRecetas(await getRecetasPendientes(pharmacyDocId));
    } catch (err) {
      if (err instanceof ForbiddenError) setSinPermiso(true);
      // Otro error (red, servidor): se reintenta en el siguiente ciclo, sin avisar al cajero.
    } finally {
      setCargando(false);
    }
  }, [pharmacyDocId, sinPermiso]);

  useEffect(() => {
    void traer();
    const t = setInterval(() => void traer(), CADA_MS);
    return () => clearInterval(t);
  }, [traer]);

  if (sinPermiso || recetas.length === 0) return null;

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setAbierto(true);
          void traer();
        }}
        className="fixed bottom-4 left-4 z-40 shadow-lg"
      >
        <FileText className="mr-1 h-4 w-4" /> Recetas del doctor ({recetas.length})
      </Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Recetas por surtir</DialogTitle>
            <DialogDescription>Las mandó el doctor desde su consultorio. Al cargarla va al carrito activo; al cobrar queda como surtida.</DialogDescription>
          </DialogHeader>
          {cargando && recetas.length === 0 && <Loader2 className="mx-auto h-5 w-5 animate-spin" />}
          <div className="max-h-[60vh] space-y-3 overflow-auto">
            {recetas.map((r) => (
              <div key={r.documentId} className="rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{r.paciente}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.folio}
                      {r.doctor ? ` · ${r.doctor}` : ""}
                      {r.pedidoEn ? ` · ${new Date(r.pedidoEn).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}` : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onCargar(r);
                      setAbierto(false);
                    }}
                  >
                    Cargar al carrito
                  </Button>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {r.lineas.map((l, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span>
                        {l.nombre}
                        {l.presentacion ? <span className="text-muted-foreground"> · {l.presentacion}</span> : null}
                        {!l.producto && <span className="ml-1 text-xs text-amber-700">(no está en catálogo)</span>}
                        {l.indicaciones && <span className="block text-xs text-muted-foreground">{l.indicaciones}</span>}
                      </span>
                      <span className="shrink-0 font-medium">× {l.cantidad}</span>
                    </li>
                  ))}
                  {r.consulta && <li className="text-xs text-muted-foreground">+ Cobro de la consulta</li>}
                </ul>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
