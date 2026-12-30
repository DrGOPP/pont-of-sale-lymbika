"use client";

import { useState, type RefObject } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ProductType } from "@/types/product";
import { useSearchProducts } from "@/api/searchProducts";
import { fetchProductosPor } from "@/api/getProductosCompra";
import { variantesDeCodigo } from "@/lib/cfdi";

interface BuscarProductoProps {
  /** `escaneado`: entró por su código exacto, no eligiéndolo de la lista. */
  onElegir: (product: ProductType, escaneado: boolean) => void;
  placeholder: string;
  autoFocus?: boolean;
  inicial?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}

/** Un código escaneado: solo dígitos y con el largo de un código de barras. */
const esCodigo = (texto: string) => /^\d{7,14}$/.test(texto);

/**
 * Buscador de producto de la compra. El lector de códigos teclea y da Enter: con un código, Enter
 * lo busca exacto y lo agrega sin pasar por la lista ni esperar el retraso del autocompletado.
 */
export function BuscarProducto({ onElegir, placeholder, autoFocus, inicial = "", inputRef }: BuscarProductoProps) {
  const [search, setSearch] = useState(inicial);
  const [escaneando, setEscaneando] = useState(0);
  const { results, loading } = useSearchProducts(search);

  function elegir(product: ProductType, escaneado = false) {
    setSearch("");
    onElegir(product, escaneado);
  }

  async function handleEnter() {
    const texto = search.trim();
    if (!texto) return;
    if (!esCodigo(texto)) {
      // Con varias opciones no se adivina: podría entrar otra presentación.
      if (!loading && results.length === 1) elegir(results[0]);
      return;
    }
    // Se limpia ya para poder escanear el siguiente mientras este se busca.
    setSearch("");
    setEscaneando((n) => n + 1);
    try {
      const encontrados = await fetchProductosPor("barCode", variantesDeCodigo(texto));
      if (encontrados.length === 1) {
        onElegir(encontrados[0], true);
      } else if (encontrados.length > 1) {
        setSearch(texto);
        toast.warning(`Hay ${encontrados.length} productos con el código ${texto}`, { description: "Elige el correcto de la lista." });
      } else {
        toast.error(`Ningún producto tiene el código ${texto}`, {
          description: "No se agregó. Búscalo por nombre.",
          duration: 10000,
        });
      }
    } catch {
      toast.error(`No se pudo buscar el código ${texto}`, { description: "No se agregó. Revisa la conexión y escanéalo otra vez.", duration: 10000 });
    } finally {
      setEscaneando((n) => n - 1);
    }
  }

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        placeholder={placeholder}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          void handleEnter();
        }}
        autoFocus={autoFocus}
      />
      {escaneando > 0 && (
        <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-muted-foreground" aria-label="Buscando código" />
      )}
      {search.trim() && (
        <div className="absolute z-10 left-0 right-0 top-full mt-1 rounded-lg border bg-background shadow-md max-h-48 overflow-y-auto">
          {/* Los resultados anteriores siguen a la vista mientras llega la
              siguiente búsqueda: así el desplegable no parpadea al teclear. */}
          {results.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">{loading ? "Buscando…" : "Sin resultados"}</p>
          )}
          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              className="w-full min-w-0 px-3 py-2 text-left text-sm hover:bg-muted flex items-center justify-between gap-2"
              onClick={() => elegir(p)}
            >
              <span className="min-w-0 flex-1 truncate" title={p.productName}>{p.productName}</span>
              <span className="text-xs text-muted-foreground shrink-0">Stock: {p.stock_central}</span>
              <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
