"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ProveedorType } from "@/types/proveedor";
import { normalizar } from "@/lib/cfdi";

interface BuscarProveedorProps {
  proveedores: ProveedorType[];
  value: string;
  onChange: (id: string) => void;
}

/** Proveedor con búsqueda: en la lista completa había que recorrerlos todos. */
export function BuscarProveedor({ proveedores, value, onChange }: BuscarProveedorProps) {
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const elegido = proveedores.find((p) => p.documentId === value);

  if (elegido && !abierto) {
    return (
      <div className="flex items-center gap-2 rounded-md border px-3 py-1 text-sm">
        <span className="min-w-0 flex-1 truncate">{elegido.name}</span>
        <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => { setTexto(""); setAbierto(true); }}>
          Cambiar
        </Button>
      </div>
    );
  }

  const buscado = normalizar(texto);
  const opciones = proveedores.filter((p) => normalizar(p.name).includes(buscado));

  function elegir(id: string) {
    onChange(id);
    setAbierto(false);
    setTexto("");
  }

  return (
    <div className="space-y-1">
      <Input
        id="proveedor"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (opciones.length === 1) elegir(opciones[0].documentId);
        }}
        placeholder="Escribe para buscar proveedor..."
        autoFocus={abierto}
      />
      <div className="max-h-40 overflow-y-auto rounded-md border">
        {opciones.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</p>}
        {opciones.map((p) => (
          <button
            key={p.documentId}
            type="button"
            className="block w-full truncate px-3 py-1.5 text-left text-sm hover:bg-muted"
            onClick={() => elegir(p.documentId)}
          >
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
