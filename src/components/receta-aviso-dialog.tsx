"use client";

import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MENSAJE_RETIRADA, type EstadoReceta } from "@/lib/receta-vigente";

type Aviso = Exclude<EstadoReceta, { estado: "vigente" }>;

interface RecetaAvisoDialogProps {
  aviso: Aviso | null;
  folio: string;
  onCerrar: () => void;
  /** Retirada: quita la receta y vacía el carrito. */
  onQuitar: () => void;
  /** Cambió: vacía el carrito y carga la versión nueva. */
  onRecargar: () => void;
  /** Sin conexión: el cajero ya confirmó con el doctor y sigue al cobro. */
  onCobrarConfirmado: () => void;
}

/** Aviso antes de cobrar cuando la receta del carrito ya no está igual (o no se pudo confirmar). */
export function RecetaAvisoDialog({ aviso, folio, onCerrar, onQuitar, onRecargar, onCobrarConfirmado }: RecetaAvisoDialogProps) {
  return (
    <Dialog open={aviso !== null} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        {aviso?.estado === "retirada" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                Receta {folio} retirada
              </DialogTitle>
              <DialogDescription className="text-base text-foreground">{MENSAJE_RETIRADA}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onCerrar}>Cerrar</Button>
              <Button variant="destructive" onClick={onQuitar}>Quitar receta y vaciar carrito</Button>
            </DialogFooter>
          </>
        )}
        {aviso?.estado === "cambio" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="h-5 w-5 text-amber-600" />
                El doctor cambió la receta {folio}
              </DialogTitle>
              <DialogDescription>Lo del carrito ya no coincide. Cárgala de nuevo antes de cobrar.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
              <Button onClick={onRecargar}>Cargar de nuevo</Button>
            </DialogFooter>
          </>
        )}
        {aviso?.estado === "sin-conexion" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <WifiOff className="h-5 w-5 text-amber-600" />
                No se pudo confirmar la receta {folio}
              </DialogTitle>
              <DialogDescription>
                No hay conexión para saber si el doctor la cambió o la retiró. Pregúntale al doctor antes de entregarla.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
              <Button onClick={onCobrarConfirmado}>Ya confirmé con el doctor, cobrar</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
