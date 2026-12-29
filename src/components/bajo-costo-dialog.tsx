"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { autorizarBajoCosto, StockApiError, type LineaParaRevisar, type LineaRevisada } from "@/api/posStock";
import { bajoCosto, motivoValido, paraRevisar } from "@/lib/bajo-costo";
import { fmtMoney } from "@/lib/format";

interface BajoCostoDialogProps {
  open: boolean;
  revisadas: LineaRevisada[];
  lineas: LineaParaRevisar[];
  pharmacy: string | null;
  /** El encargado autorizó: sigue el cobro con la autorización firmada. */
  onAutorizado: (token: string, autorizoNombre: string) => void;
  /** Cancelar: el carrito queda igual y no se crea ninguna venta. */
  onCancel: () => void;
}

/**
 * Antes de cobrar: lista lo que queda abajo del costo con su precio mínimo y pide usuario y
 * clave de un encargado (no el que cobra) y el motivo. La clave solo vive en este estado y se
 * borra al cerrar o si el servidor la rechaza.
 */
export function BajoCostoDialog({ open, revisadas, lineas, pharmacy, onAutorizado, onCancel }: BajoCostoDialogProps) {
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bajo = bajoCosto(revisadas);
  const revisar = paraRevisar(revisadas);

  function cerrar() {
    setClave("");
    setError(null);
    onCancel();
  }

  async function autorizar() {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await autorizarBajoCosto({ identifier: usuario.trim(), password: clave, motivo: motivo.trim(), pharmacy, lines: lineas });
      setClave("");
      if (!r.token) {
        // El costo cambió entre la revisión y la autorización y ya nada queda abajo.
        onAutorizado("", r.autorizoNombre ?? "");
        return;
      }
      onAutorizado(r.token, r.autorizoNombre ?? usuario.trim());
      setMotivo("");
    } catch (e) {
      setClave("");
      setError(e instanceof StockApiError ? e.message : "No se pudo autorizar. Revisa la conexión e intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  const listo = usuario.trim() !== "" && clave !== "" && motivoValido(motivo) && !enviando;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Venta abajo del costo
          </DialogTitle>
          <DialogDescription>Para cobrar así, un encargado debe autorizar con su usuario y escribir el motivo.</DialogDescription>
        </DialogHeader>

        <ul className="divide-y rounded border text-sm">
          {bajo.map((l) => (
            <li key={l.idx} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate">{l.productName ?? "Producto"}</span>
              <span className="shrink-0 text-right text-xs">
                <span className="text-destructive">Cobras {fmtMoney(l.precioSinIva)} s/IVA</span>
                <br />
                Mínimo <b>{fmtMoney(l.minimoConIva ?? 0)}</b> con IVA
              </span>
            </li>
          ))}
        </ul>
        {revisar.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Quedan para revisar, sin bloquear:{" "}
            {revisar.map((l) => `${l.productName ?? "Producto"} (${l.estado === "sin-costo" ? "sin costo registrado" : "posible costo mal capturado"})`).join(", ")}.
          </p>
        )}

        <form
          className="space-y-3"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (listo) void autorizar();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="bc-usuario">Usuario del encargado</Label>
              <Input id="bc-usuario" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="off" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bc-clave">Clave</Label>
              <Input id="bc-clave" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bc-motivo">Motivo</Label>
            <Input id="bc-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="p. ej. precio pactado con el cliente" />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={cerrar} disabled={enviando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!listo}>
              {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
              Autorizar y cobrar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
