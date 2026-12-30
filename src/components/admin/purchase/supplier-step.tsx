"use client";

import { useState, useRef } from "react";
import { DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Paperclip, X } from "lucide-react";
import { ProveedorType } from "@/types/proveedor";
import { PharmacyType } from "@/types/pharmacy";

/** Valor del selector de destino para la bodega central. */
export const DESTINO_BODEGA = "bodega";
import { NewSupplierForm } from "./new-supplier-form";
import { BuscarProveedor } from "./buscar-proveedor";
import { FacturaCargada } from "./types";
import { permisoApi, usePermisos } from "@/lib/permisos-context";
import { fmtMoney } from "@/lib/format";

interface SupplierStepProps {
  allProveedores: ProveedorType[];
  loadingProveedores: boolean;
  proveedorDocId: string;
  onProveedorChange: (id: string) => void;
  onProveedorCreated: (proveedor: ProveedorType) => void;
  file: File | null;
  /** Con un XML de factura, además de adjuntarlo llena la compra. */
  onFileChange: (f: File | null) => void;
  factura: FacturaCargada | null;
  leyendoFactura: boolean;
  /** Nombre del archivo de una captura retomada: el archivo en sí no se pudo guardar. */
  archivoPerdido: string | null;
  notas: string;
  onNotasChange: (n: string) => void;
  pharmacies: PharmacyType[];
  destino: string;
  onDestinoChange: (d: string) => void;
  onNext: () => void;
  onClose: () => void;
}

export function SupplierStep({
  allProveedores,
  loadingProveedores,
  proveedorDocId,
  onProveedorChange,
  onProveedorCreated,
  file,
  onFileChange,
  factura,
  leyendoFactura,
  archivoPerdido,
  notas,
  onNotasChange,
  pharmacies,
  destino,
  onDestinoChange,
  onNext,
  onClose,
}: SupplierStepProps) {
  const puedeCrearProveedor = usePermisos().puede(permisoApi("proveedor", "create"));
  const [showNewForm, setShowNewForm] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function handleCreated(proveedor: ProveedorType) {
    onProveedorCreated(proveedor);
    setShowNewForm(false);
  }

  return (
    <>
      <div className="min-w-0 space-y-4">
        <div className="space-y-1.5">
          <Label>Factura (opcional)</Label>
          {file ? (
            <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Paperclip className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => {
                  onFileChange(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                aria-label="Archivo de la factura"
                onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
              />
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={leyendoFactura || loadingProveedores}
                onClick={() => fileRef.current?.click()}
              >
                {leyendoFactura ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Paperclip className="mr-1.5 h-4 w-4" />}
                {leyendoFactura ? "Leyendo factura..." : "Subir factura"}
              </Button>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {factura
              ? `Factura ${factura.folio || factura.uuid} de ${factura.emisorNombre} por ${fmtMoney(factura.total)}. Ya se llenaron los productos.`
              : "Con el XML se llenan solos los productos, cantidades y costos. Un PDF o foto solo queda adjunto."}
          </p>
          {archivoPerdido && !file && (
            <p className="text-xs text-amber-700">Vuelve a adjuntar &quot;{archivoPerdido}&quot;: el archivo no se conserva al cerrar.</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="proveedor">Proveedor</Label>
          {loadingProveedores ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
            </div>
          ) : (
            <BuscarProveedor proveedores={allProveedores} value={proveedorDocId} onChange={onProveedorChange} />
          )}

          {!showNewForm && puedeCrearProveedor && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => setShowNewForm(true)}
            >
              + Crear nuevo proveedor
            </button>
          )}
        </div>

        {showNewForm && (
          <NewSupplierForm
            onCreated={handleCreated}
            onCancel={() => setShowNewForm(false)}
          />
        )}

        <div className="space-y-1.5">
          <Label>Entra a</Label>
          <Select value={destino} onValueChange={onDestinoChange}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DESTINO_BODEGA}>Bodega central</SelectItem>
              {pharmacies.map((p) => (
                <SelectItem key={p.documentId} value={p.documentId}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notas">Notas (opcional)</Label>
          <Textarea
            id="notas"
            value={notas}
            onChange={(e) => onNotasChange(e.target.value)}
            placeholder="Observaciones sobre esta compra..."
            rows={2}
          />
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        {/* Obligatorio: sin proveedor la compra no sirve para comparar costos. */}
        <Button onClick={onNext} disabled={!proveedorDocId}>Siguiente</Button>
      </DialogFooter>
    </>
  );
}
