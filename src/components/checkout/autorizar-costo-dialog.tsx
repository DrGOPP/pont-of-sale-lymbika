"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AutorizacionCosto, LineaBajoCosto } from "@/types/venta";
import { fmtMoney } from "@/lib/format";

interface AutorizarCostoDialogProps {
  lineas: LineaBajoCosto[];
  /** Por qué se rechazó el intento anterior (contraseña incorrecta, sin permiso…). */
  error: string | null;
  loading: boolean;
  /** `true` al abrir el cobro; `false` si se detectó hasta registrar la venta. */
  antesDeCobrar: boolean;
  onAutorizar: (autorizacion: AutorizacionCosto) => void;
  onCancelar: () => void;
}

/**
 * Pide a un encargado que autorice vender abajo del costo. Quien valida el usuario, el permiso y
 * el costo es el backend; no cambia la sesión del cajero. Se monta solo mientras se necesita,
 * así la contraseña no queda en memoria para la siguiente venta.
 */
export function AutorizarCostoDialog({ lineas, error, loading, antesDeCobrar, onAutorizar, onCancelar }: AutorizarCostoDialogProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [motivo, setMotivo] = useState("");
  const completo = identifier.trim() !== "" && password !== "" && motivo.trim().length >= 5;

  return (
    <Dialog open onOpenChange={(v) => !v && !loading && onCancelar()}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Precio abajo del costo
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (completo && !loading) onAutorizar({ identifier: identifier.trim(), password, motivo: motivo.trim() });
          }}
        >
          <ul className="divide-y rounded-lg border text-sm">
            {lineas.map((l, i) => (
              <li key={i} className="px-3 py-2">
                <p className="font-medium">{l.producto}</p>
                <p className="text-xs text-muted-foreground">
                  x{l.cantidad} · precio sin IVA {fmtMoney(l.precio)} · costo {fmtMoney(l.costo)} ·{" "}
                  <span className="text-destructive">pérdida {fmtMoney((l.costo - l.precio) * l.cantidad)}</span>
                </p>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            {antesDeCobrar ? "Todavía no le cobres al cliente. Corrige el precio en el carrito o pide que un" : "La venta todavía no se registra. Un"}{" "}
            encargado {antesDeCobrar ? "la autorice" : "puede autorizarla"} con su usuario; queda guardado quién y por qué.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="aut-motivo">Motivo</Label>
            <Textarea id="aut-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="aut-usuario">Usuario del encargado</Label>
              {/* Sin autocompletar: el navegador pondría la cuenta guardada en la caja. */}
              <Input id="aut-usuario" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="aut-password">Contraseña</Label>
              <Input
                id="aut-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancelar} disabled={loading}>
              {antesDeCobrar ? "Volver al carrito" : "Cancelar venta"}
            </Button>
            <Button type="submit" disabled={!completo || loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {antesDeCobrar ? "Autorizar" : "Autorizar y cobrar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
