"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProductType } from "@/types/product";
import { ProveedorType } from "@/types/proveedor";
import { CompraItem } from "@/types/compra";
import { useGetProveedores } from "@/api/getProveedores";
import { postUpload } from "@/api/postUpload";
import { postCompra } from "@/api/postCompra";
import { newIdemKey } from "@/api/posStock";
import { patchProduct } from "@/api/patchProduct";
import { fetchComprasDeProducto } from "@/api/getComprasDeProducto";
import { costosPorProveedor, type CostoProveedor } from "@/lib/costos-proveedor";
import { fetchPharmacies } from "@/api/getPharmacies";
import { avisoStockPendiente, runOrQueue } from "@/lib/pending-stock";
import { usePermisos } from "@/lib/permisos-context";
import { useCaja } from "@/lib/caja-context";
import { PharmacyType } from "@/types/pharmacy";
import { getUser } from "@/lib/auth";
import { LocalPurchaseItem, LoteRow, OpcionPrecioCatalogo } from "./purchase/types";
import {
  cambiaPrecioCatalogo,
  conCostoInicial,
  itemQuantity,
  itemCostoParaCatalogo,
  loteTotalLine,
  comprasTotal,
  ivaToImpuestoProducto,
  ivaDesdeProducto,
  nuevoPrecioMostrador,
  quedaAbajoDelCosto,
} from "./purchase/helpers";
import { SupplierStep, DESTINO_BODEGA } from "./purchase/supplier-step";
import { ItemsStep } from "./purchase/items-step";
import { ConfirmStep } from "./purchase/confirm-step";

interface NewPurchaseDialogProps {
  open: boolean;
  onClose: () => void;
  onCompraComplete: () => void;
}

type Step = "proveedor" | "items" | "confirm";

export function NewPurchaseDialog({
  open,
  onClose,
  onCompraComplete,
}: NewPurchaseDialogProps) {
  const { result: proveedores, loading: loadingProveedores } = useGetProveedores();

  const [step, setStep] = useState<Step>("proveedor");
  const { caja } = useCaja();
  const [pharmacies, setPharmacies] = useState<PharmacyType[]>([]);
  // Por defecto la mercancía entra a la farmacia de la caja abierta; sin caja, a bodega.
  const defaultDestino = caja?.pharmacy?.documentId ?? DESTINO_BODEGA;
  const [destino, setDestino] = useState<string>(defaultDestino);

  useEffect(() => {
    if (!open) return;
    fetchPharmacies().then(setPharmacies).catch(() => setPharmacies([]));
  }, [open]);

  // Shared state across steps
  const [proveedorDocId, setProveedorDocId] = useState<string>("");
  // Los costos llegan después de agregar el producto: al aplicarlos se usa el proveedor de ese
  // momento, no el que había cuando se pidieron.
  const proveedorRef = useRef("");
  // Una llave por captura: confirmar otra vez la misma ventana no guarda otra compra.
  const opKey = useRef(newIdemKey());
  const [localProveedores, setLocalProveedores] = useState<ProveedorType[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [notas, setNotas] = useState("");
  const [items, setItems] = useState<LocalPurchaseItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La compra hace varias escrituras seguidas (compra → inventario → costo del producto). Si al
  // rol le falta una, se avisa antes de guardar: si no, la compra quedaba a medias (registrada
  // pero sin inventario, o con inventario pero sin el costo nuevo).
  const { puede } = usePermisos();
  const permisosFaltantes = [
    { accion: "api::compra-pos.compra-pos.create", etiqueta: "Compra-pos → create (guardar la compra)" },
    { accion: "api::pos-stock.pos-stock.purchase", etiqueta: "Pos-stock → purchase (ingresar el inventario y los lotes)" },
    { accion: "api::product.product.update", etiqueta: "Product → update (guardar el costo y el IVA en el producto)" },
    ...(file
      ? [{ accion: "plugin::upload.content-api.upload", etiqueta: "Upload → upload (adjuntar el archivo)" }]
      : []),
  ]
    .filter((p) => !puede(p.accion))
    .map((p) => p.etiqueta);

  const allProveedores = useMemo(
    () => [...proveedores, ...localProveedores],
    [proveedores, localProveedores]
  );

  const selectedProveedor = allProveedores.find((p) => p.documentId === proveedorDocId) ?? null;

  const total = comprasTotal(items);

  function handleProveedorChange(id: string) {
    proveedorRef.current = id;
    setProveedorDocId(id);
    setItems((prev) => prev.map((item) => conCostoInicial(item, id)));
  }

  function resetDialog() {
    setStep("proveedor");
    opKey.current = newIdemKey();
    proveedorRef.current = "";
    setProveedorDocId("");
    setLocalProveedores([]);
    setFile(null);
    setNotas("");
    setDestino(defaultDestino);
    setItems([]);
    setLoading(false);
    setError(null);
  }

  function handleClose() {
    resetDialog();
    onClose();
  }

  function updateItem(idx: number, patch: Partial<LocalPurchaseItem>) {
    setItems((prev) => prev.map((item, i) => (i !== idx ? item : { ...item, ...patch })));
  }

  /**
   * Renglón en blanco para un producto. Hereda el costo del último renglón porque lo
   * habitual es que los lotes de una misma compra lleguen al mismo precio; cuando el
   * proveedor factura distinto, se corrige solo ese renglón.
   */
  function nuevoLote(lotes: LoteRow[]): LoteRow {
    return { numeroLote: "", cantidad: 1, costoUnitario: lotes.at(-1)?.costoUnitario ?? 0, costoManual: lotes.at(-1)?.costoManual };
  }

  // Lo que ha cobrado cada proveedor. Si falla, la compra sigue con el costo del catálogo.
  async function cargarCostos(productDocId: string) {
    let costos: CostoProveedor[] | null = null;
    try {
      costos = costosPorProveedor(await fetchComprasDeProducto(productDocId), productDocId);
    } catch {
      costos = null;
    }
    setItems((prev) =>
      prev.map((item) =>
        item.product !== productDocId
          ? item
          : conCostoInicial({ ...item, costosProveedor: costos }, proveedorRef.current)
      )
    );
  }

  // Agrega el producto (con 1 renglón de lote vacío). Si ya existe, agrega otro renglón.
  function handleAddProduct(product: ProductType) {
    if (!items.some((i) => i.productId === product.id)) void cargarCostos(product.documentId);
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id);
      if (idx !== -1) {
        return prev.map((item, i) =>
          i !== idx ? item : { ...item, lotes: [...item.lotes, nuevoLote(item.lotes)] }
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          product: product.documentId,
          productName: product.productName,
          stockActual: product.stock_central ?? 0,
          // Arranca con la tasa que el producto ya tiene: al confirmar se sobrescribe
          // el `impuesto` del producto, así que un valor fijo aquí la borraría.
          iva: ivaDesdeProducto(product),
          precioCatalogoActual: product.priceMember ?? null,
          precioVenta: product.price ?? null,
          lotes: [{ numeroLote: "", cantidad: 1, costoUnitario: product.priceMember ?? 0 }],
        },
      ];
    });
  }

  function handleChangeIva(idx: number, value: "iva8" | "iva16" | "exento") {
    updateItem(idx, { iva: value });
  }

  function handleAddLote(idx: number) {
    setItems((prev) =>
      prev.map((item, i) => (i !== idx ? item : { ...item, lotes: [...item.lotes, nuevoLote(item.lotes)] }))
    );
  }

  // Quita un renglón; si era el último del producto, quita el producto.
  function handleRemoveLote(itemIdx: number, loteIdx: number) {
    setItems((prev) =>
      prev.flatMap((item, i) => {
        if (i !== itemIdx) return [item];
        const lotes = item.lotes.filter((_, li) => li !== loteIdx);
        return lotes.length === 0 ? [] : [{ ...item, lotes }];
      })
    );
  }

  function updateLote(itemIdx: number, loteIdx: number, patch: Partial<LocalPurchaseItem["lotes"][number]>) {
    setItems((prev) =>
      prev.map((item, i) =>
        i !== itemIdx
          ? item
          : { ...item, lotes: item.lotes.map((l, li) => (li !== loteIdx ? l : { ...l, ...patch })) }
      )
    );
  }

  function handleChangeLoteNumero(itemIdx: number, loteIdx: number, value: string) {
    updateLote(itemIdx, loteIdx, { numeroLote: value });
  }

  function handleChangeLoteCantidad(itemIdx: number, loteIdx: number, value: string) {
    updateLote(itemIdx, loteIdx, { cantidad: Math.max(1, parseInt(value) || 1) });
  }

  function handleChangeLoteCosto(itemIdx: number, loteIdx: number, value: string) {
    updateLote(itemIdx, loteIdx, { costoUnitario: Math.max(0, parseFloat(value) || 0), costoManual: true });
  }

  function handleChangeCostoCatalogo(idx: number, value: string) {
    const costoCatalogo = value.trim() === "" ? undefined : Math.max(0, parseFloat(value) || 0);
    updateItem(idx, { costoCatalogo });
  }

  function handleChangeOpcionPrecio(idx: number, value: OpcionPrecioCatalogo) {
    updateItem(idx, { opcionPrecio: value });
  }

  function handleChangePrecioVenta(idx: number, value: string) {
    updateItem(idx, { precioVentaNuevo: value.trim() === "" ? undefined : Math.max(0, parseFloat(value) || 0) });
  }

  function handleChangeMotivo(idx: number, value: string) {
    updateItem(idx, { motivoBajoPrecio: value });
  }

  function handleChangeLoteCaducidad(itemIdx: number, loteIdx: number, value: string) {
    updateLote(itemIdx, loteIdx, { fechaCaducidad: value || undefined });
  }

  function handleRemoveItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const operador = getUser()?.username ?? "";

      let uploadId: number | undefined;
      if (file) {
        uploadId = await postUpload(file);
      }

      // Aplanar: un CompraItem por renglón de lote.
      const compraItems: CompraItem[] = items.flatMap((item) =>
        item.lotes.map((lote) => ({
          product: item.product,
          productName: item.productName,
          quantity: lote.cantidad,
          costoUnitario: lote.costoUnitario,
          iva: item.iva,
          totalLine: loteTotalLine(lote, item.iva),
          ...(lote.numeroLote.trim() ? { numeroLote: lote.numeroLote.trim() } : {}),
          ...(lote.fechaCaducidad ? { fechaCaducidad: lote.fechaCaducidad } : {}),
          ...(quedaAbajoDelCosto(item) ? { motivoBajoPrecio: item.motivoBajoPrecio?.trim() } : {}),
        }))
      );

      const compraDocId = await postCompra(
        {
          opKey: opKey.current,
          fecha: new Date().toISOString(),
          total,
          operador,
          estado: "registrada",
          ...(notas.trim() ? { notas: notas.trim() } : {}),
          ...(proveedorDocId ? { proveedor: proveedorDocId } : {}),
          ...(destino !== DESTINO_BODEGA ? { destination_pharmacy: destino } : {}),
          items: compraItems,
        },
        uploadId
      );

      // Stock y lotes los ingresa el servidor, en una transacción, al destino de la compra
      // (a la bodega mientras el stock por farmacia no esté activo). Si falla queda en la cola;
      // el backend no ingresa dos veces la misma compra.
      const stock = await runOrQueue("purchase", compraDocId, "Compra");

      // Costo y tasa de IVA del catálogo: siguen por el PUT normal del producto.
      // La compra ya está guardada: un fallo aquí se avisa, pero no puede dejar el diálogo abierto
      // con error, porque al volver a confirmar se registraba otra compra igual.
      const sinActualizar: string[] = [];
      let motivo = "";
      for (const item of items) {
        try {
          const mostrador = nuevoPrecioMostrador(item);
          await patchProduct(item.product, {
            ...(mostrador !== undefined ? { price: mostrador } : {}),
            ...(cambiaPrecioCatalogo(item) ? { priceMember: itemCostoParaCatalogo(item) } : {}),
            impuesto: ivaToImpuestoProducto(item.iva),
          });
        } catch (err) {
          sinActualizar.push(item.productName);
          motivo = err instanceof Error ? err.message : "Error desconocido";
        }
      }
      if (sinActualizar.length > 0) {
        toast.warning("La compra sí se registró, pero faltó actualizar productos", {
          description: `No la captures otra vez. Revisa precio e IVA en Productos de: ${sinActualizar.join(", ")}. Motivo: ${motivo}`,
          duration: 15000,
        });
      }

      // Al final para que quede encima: es el aviso más grave de los dos.
      if (!stock) {
        const aviso = avisoStockPendiente("purchase", compraDocId);
        toast[aviso.permanente ? "error" : "warning"](aviso.titulo, { description: aviso.descripcion, duration: 15000 });
      }

      const totalUnidades = items.reduce((sum, i) => sum + itemQuantity(i), 0);
      const lotesCreados = items.reduce(
        (sum, i) => sum + i.lotes.filter((l) => l.numeroLote.trim()).length,
        0
      );
      // Solo si todo salió bien: los avisos se apilan y el verde tapaba al de "no la captures otra vez".
      if (stock && sinActualizar.length === 0) {
        toast.success("Compra registrada", {
          description: `${items.length} producto(s) · ${totalUnidades} unidad(es)` +
            (lotesCreados > 0 ? ` · ${lotesCreados} lote(s)` : ""),
        });
      }

      onCompraComplete();
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al registrar la compra");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)] sm:max-w-xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>Nueva Compra</DialogTitle>
        </DialogHeader>

        {step === "proveedor" && (
          <SupplierStep
            allProveedores={allProveedores}
            loadingProveedores={loadingProveedores}
            proveedorDocId={proveedorDocId}
            onProveedorChange={handleProveedorChange}
            onProveedorCreated={(p) => {
              setLocalProveedores((prev) => [...prev, p]);
              handleProveedorChange(p.documentId);
            }}
            file={file}
            onFileChange={setFile}
            notas={notas}
            onNotasChange={setNotas}
            pharmacies={pharmacies}
            destino={destino}
            onDestinoChange={setDestino}
            onNext={() => setStep("items")}
            onClose={handleClose}
          />
        )}

        {step === "items" && (
          <ItemsStep
            items={items}
            proveedorDocId={proveedorDocId}
            onAddProduct={handleAddProduct}
            onChangeLoteCosto={handleChangeLoteCosto}
            onChangeCostoCatalogo={handleChangeCostoCatalogo}
            onChangeOpcionPrecio={handleChangeOpcionPrecio}
            onChangePrecioVenta={handleChangePrecioVenta}
            onChangeMotivo={handleChangeMotivo}
            onChangeIva={handleChangeIva}
            onAddLote={handleAddLote}
            onRemoveLote={handleRemoveLote}
            onChangeLoteNumero={handleChangeLoteNumero}
            onChangeLoteCantidad={handleChangeLoteCantidad}
            onChangeLoteCaducidad={handleChangeLoteCaducidad}
            onRemoveItem={handleRemoveItem}
            onNext={() => setStep("confirm")}
            onBack={() => setStep("proveedor")}
          />
        )}

        {step === "confirm" && (
          <ConfirmStep
            selectedProveedor={selectedProveedor}
            destinoNombre={destino === DESTINO_BODEGA ? "Bodega central" : pharmacies.find((p) => p.documentId === destino)?.nombre ?? "Farmacia"}
            file={file}
            notas={notas}
            items={items}
            total={total}
            loading={loading}
            error={error}
            permisosFaltantes={permisosFaltantes}
            onConfirm={handleConfirm}
            onBack={() => setStep("items")}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
