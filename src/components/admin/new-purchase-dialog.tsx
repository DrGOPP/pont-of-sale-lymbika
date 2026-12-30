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
import { fetchProductosPor, fetchProductosPorNombre } from "@/api/getProductosCompra";
import { fetchCompraPorCfdi } from "@/api/getCompraPorCfdi";
import { CfdiError, esXml, leerCfdi, variantesDeCodigo } from "@/lib/cfdi";
import { enParalelo } from "@/lib/en-paralelo";
import { borrarBorrador, guardarBorrador, leerBorrador } from "@/lib/borrador-compra";
import { productoRecordado, proveedorDeFactura, recordarRelaciones } from "@/lib/relaciones-proveedor";
import { sugerirProducto, terminosDeBusqueda } from "@/lib/sugerir-producto";
import { productImpuesto } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { fetchPharmacies } from "@/api/getPharmacies";
import { avisoStockPendiente, runOrQueue } from "@/lib/pending-stock";
import { usePermisos } from "@/lib/permisos-context";
import { useCaja } from "@/lib/caja-context";
import { PharmacyType } from "@/types/pharmacy";
import { getUser } from "@/lib/auth";
import { FacturaCargada, LocalPurchaseItem, LoteRow, OpcionPrecioCatalogo, PendienteFactura } from "./purchase/types";
import {
  cambiosDeProducto,
  conCostoInicial,
  itemQuantity,
  loteTotalLine,
  comprasTotal,
  ivaToImpuestoProducto,
  ivaDesdeProducto,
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

/**
 * Productos que se guardan a la vez al confirmar. Pocos a propósito: el servidor atiende al mismo
 * tiempo los cobros de todas las cajas.
 */
const GUARDADOS_A_LA_VEZ = 3;

/** Renglón de un producto que entra a la compra, todavía sin lotes. */
function itemDesdeProducto(product: ProductType): LocalPurchaseItem {
  return {
    productId: product.id,
    product: product.documentId,
    productName: product.productName,
    stockActual: product.stock_central ?? 0,
    // Arranca con la tasa que el producto ya tiene: al confirmar se escribe la que quede aquí,
    // así que un valor fijo la borraría.
    iva: ivaDesdeProducto(product),
    impuestoActual: productImpuesto(product),
    precioCatalogoActual: product.priceMember ?? null,
    precioVenta: product.price ?? null,
    lotes: [],
  };
}

/** Pone un renglón de la factura en su producto; si ya estaba en la compra, como otro renglón. */
function conConcepto(items: LocalPurchaseItem[], concepto: PendienteFactura, product: ProductType): LocalPurchaseItem[] {
  const lote: LoteRow = {
    numeroLote: "",
    cantidad: Math.max(1, Math.round(concepto.cantidad)),
    costoUnitario: concepto.costoUnitario,
    costoManual: true,
    concepto,
  };
  const previo = items.find((i) => i.product === product.documentId);
  const base = previo ?? itemDesdeProducto(product);
  const nuevo = { ...base, iva: concepto.iva, ivaDeFactura: true, lotes: [...base.lotes, lote] };
  return previo ? items.map((i) => (i === previo ? nuevo : i)) : [...items, nuevo];
}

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
  const [factura, setFactura] = useState<FacturaCargada | null>(null);
  const [pendientes, setPendientes] = useState<PendienteFactura[]>([]);
  // Fuera del borrador: traen precio e IVA del catálogo, que al retomar ya pueden ser otros.
  const [sugerencias, setSugerencias] = useState<Record<string, ProductType>>({});
  const [leyendoFactura, setLeyendoFactura] = useState(false);
  const [archivoPerdido, setArchivoPerdido] = useState<string | null>(null);
  const [compraGuardada, setCompraGuardada] = useState<string | null>(null);
  const [retomada, setRetomada] = useState(false);
  const [descartando, setDescartando] = useState(false);
  // Hasta leer el borrador no se guarda nada: el estado vacío del arranque lo pisaría.
  const [borradorListo, setBorradorListo] = useState(false);
  const [avance, setAvance] = useState<string | null>(null);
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

  const hayCaptura = items.length > 0 || pendientes.length > 0 || notas.trim() !== "";

  // Al abrir se retoma la captura que quedó a medias.
  useEffect(() => {
    if (!open) return;
    const b = leerBorrador();
    if (b) {
      opKey.current = b.opKey;
      proveedorRef.current = b.proveedorDocId;
      setStep(b.step);
      setProveedorDocId(b.proveedorDocId);
      setDestino(b.destino);
      setNotas(b.notas);
      setItems(b.items);
      setPendientes(b.pendientes);
      setFactura(b.factura);
      setArchivoPerdido(b.compraGuardada ? null : b.archivoNombre);
      setCompraGuardada(b.compraGuardada);
      setRetomada(true);
      void actualizarDesdeCatalogo(b.items);
      void cargarSugerencias(b.pendientes);
    }
    setBorradorListo(true);
    // Solo al abrir: después manda lo que está en pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !borradorListo) return;
    if (!hayCaptura) {
      borrarBorrador();
      return;
    }
    guardarBorrador({
      opKey: opKey.current,
      step,
      proveedorDocId,
      destino,
      notas,
      archivoNombre: file?.name ?? archivoPerdido,
      items,
      pendientes,
      factura,
      compraGuardada,
    });
  }, [open, borradorListo, hayCaptura, step, proveedorDocId, destino, notas, file, archivoPerdido, items, pendientes, factura, compraGuardada]);

  /**
   * Precio e IVA de hoy para una captura retomada: pudieron cambiar mientras tanto, y contra ellos
   * se decide qué se escribe. Si no se pueden leer, el IVA se vuelve a escribir como antes.
   */
  async function actualizarDesdeCatalogo(previos: LocalPurchaseItem[]) {
    if (previos.length === 0) return;
    let productos: ProductType[] = [];
    try {
      productos = await fetchProductosPor("documentId", previos.map((i) => i.product));
    } catch {
      // Sin conexión se sigue con lo capturado.
    }
    const porId = new Map(productos.map((p) => [p.documentId, p]));
    setItems((prev) =>
      prev.map((item) => {
        const p = porId.get(item.product);
        if (!p) return { ...item, impuestoActual: undefined };
        const sinTocar = !item.ivaDeFactura && ivaToImpuestoProducto(item.iva) === item.impuestoActual;
        return {
          ...item,
          iva: sinTocar ? ivaDesdeProducto(p) : item.iva,
          impuestoActual: productImpuesto(p),
          precioCatalogoActual: p.priceMember ?? null,
          precioVenta: p.price ?? null,
        };
      })
    );
    await enParalelo(previos.filter((i) => !i.costosProveedor), 4, (i) => cargarCostos(i.product));
  }

  /** Producto probable de cada renglón sin código. Si falla, se eligen buscándolos. */
  async function cargarSugerencias(porRelacionar: PendienteFactura[]) {
    if (porRelacionar.length === 0) return;
    const captura = opKey.current;
    try {
      const candidatos = await fetchProductosPorNombre(porRelacionar.flatMap((p) => terminosDeBusqueda(p.descripcion)));
      if (captura !== opKey.current) return;
      setSugerencias(
        Object.fromEntries(
          porRelacionar.flatMap((p) => {
            const product = sugerirProducto(p.descripcion, candidatos);
            return product ? [[p.id, product]] : [];
          })
        )
      );
    } catch {
      // Sin sugerencias se sigue con el buscador.
    }
  }

  function handleFileChange(f: File | null) {
    setFile(f);
    if (f) setArchivoPerdido(null);
    if (f && esXml(f)) void cargarFactura(f);
  }

  /** Llena la compra con el XML: lo que se reconoce entra directo y lo demás queda por relacionar. */
  async function cargarFactura(f: File) {
    if (factura) {
      toast.warning("Esta compra ya tiene una factura cargada", {
        description: "El archivo nuevo solo queda adjunto. Para empezar con otra factura, descarta la captura.",
      });
      return;
    }
    const captura = opKey.current;
    setLeyendoFactura(true);
    try {
      const { conceptos, ...datos } = leerCfdi(await f.text());

      try {
        const folio = await fetchCompraPorCfdi(datos.uuid);
        if (folio) {
          if (captura === opKey.current) setFile(null);
          toast.error("Esta factura ya está registrada", {
            description: `Es la compra ${folio}. No se cargó para no ingresar dos veces la mercancía.`,
            duration: 15000,
          });
          return;
        }
      } catch {
        toast.warning("No se pudo revisar si esta factura ya estaba registrada", {
          description: "Revísalo en el historial de compras antes de confirmar.",
          duration: 15000,
        });
      }

      const recordados = conceptos.flatMap((c) => productoRecordado(datos.emisorRfc, c.clave) ?? []);
      const codigos = conceptos.flatMap((c) => c.codigos.flatMap(variantesDeCodigo));
      const [porRelacion, porCodigo] = await Promise.all([
        fetchProductosPor("documentId", recordados),
        fetchProductosPor("barCode", codigos),
      ]);
      // La cerraron o descartaron mientras se leía.
      if (captura !== opKey.current) return;

      const reconocidos: { concepto: PendienteFactura; product: ProductType }[] = [];
      const porRelacionar: PendienteFactura[] = [];
      conceptos.forEach((c, i) => {
        const concepto = { ...c, id: `${datos.uuid}-${i}` };
        const recordado = productoRecordado(datos.emisorRfc, c.clave);
        const variantes = c.codigos.flatMap(variantesDeCodigo);
        const conCodigo = porCodigo.filter((p) => variantes.includes(p.barCode));
        const product =
          porRelacion.find((p) => p.documentId === recordado) ?? (conCodigo.length === 1 ? conCodigo[0] : undefined);
        // Una cantidad con fracción no se redondea sin que alguien la vea.
        if (product && Number.isInteger(c.cantidad)) reconocidos.push({ concepto, product });
        else porRelacionar.push(concepto);
      });

      setFactura(datos);
      setPendientes(porRelacionar);
      setItems((prev) => reconocidos.reduce((lista, r) => conConcepto(lista, r.concepto, r.product), prev));
      const proveedor = proveedorRef.current
        ? undefined
        : proveedorDeFactura(datos.emisorRfc, datos.emisorNombre, allProveedores);
      if (proveedor) handleProveedorChange(proveedor.documentId);
      if (proveedor || proveedorRef.current) setStep("items");
      toast.success(`Factura leída: ${conceptos.length} renglón(es)`, {
        description:
          porRelacionar.length > 0
            ? `${reconocidos.length} ya tienen producto y ${porRelacionar.length} falta(n) por relacionar.`
            : "Revisa cantidades y captura lote y caducidad.",
      });
      void cargarSugerencias(porRelacionar);
      void enParalelo([...new Set(reconocidos.map((r) => r.product.documentId))], 4, cargarCostos);
    } catch (err) {
      if (captura === opKey.current && !(err instanceof CfdiError && err.conservarAdjunto)) setFile(null);
      toast.error("No se pudo cargar la factura", {
        description: err instanceof CfdiError ? err.message : "Falló la conexión al buscar los productos. Súbela otra vez.",
        duration: 15000,
      });
    } finally {
      setLeyendoFactura(false);
    }
  }

  function handleAsignarPendiente(pendiente: PendienteFactura, product: ProductType) {
    if (!items.some((i) => i.product === product.documentId)) void cargarCostos(product.documentId);
    // La factura repite el artículo cuando sale de varios lotes: se relacionan todos de una vez.
    const mismos = pendientes.filter(
      (p) =>
        p.id === pendiente.id ||
        (p.clave === pendiente.clave && p.descripcion === pendiente.descripcion && Number.isInteger(p.cantidad))
    );
    const ids = new Set(mismos.map((p) => p.id));
    setItems((prev) => mismos.reduce((lista, p) => conConcepto(lista, p, product), prev));
    setPendientes((prev) => prev.filter((p) => !ids.has(p.id)));
  }

  function handleNoEsProducto(idx: number) {
    const item = items[idx];
    const conceptos = item.lotes.flatMap((l) => l.concepto ?? []);
    const ids = new Set(conceptos.map((c) => c.id));
    // Un renglón partido en varios lotes regresa una sola vez, con la cantidad de la factura.
    setPendientes((prev) => [...prev, ...conceptos.filter((c, i) => conceptos.findIndex((o) => o.id === c.id) === i)]);
    setItems((prev) =>
      prev.flatMap((i) => {
        if (i.product !== item.product) return [i];
        const lotes = i.lotes.filter((l) => !l.concepto || !ids.has(l.concepto.id));
        return lotes.length > 0 ? [{ ...i, lotes }] : [];
      })
    );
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
    setFactura(null);
    setPendientes([]);
    setSugerencias({});
    setLeyendoFactura(false);
    setArchivoPerdido(null);
    setCompraGuardada(null);
    setRetomada(false);
    setDescartando(false);
    setBorradorListo(false);
    setAvance(null);
    setLoading(false);
    setError(null);
  }

  /** Cierra sin perder nada: la captura queda en el borrador y se retoma al volver a abrir. */
  function handleClose() {
    if (loading) return;
    if (hayCaptura) {
      toast.info("La captura quedó guardada en esta computadora", { description: "Abre Nueva compra para continuarla." });
    }
    resetDialog();
    onClose();
  }

  function handleDescartar() {
    borrarBorrador();
    resetDialog();
    // Sigue abierta, ya vacía, para capturar otra.
    setBorradorListo(true);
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
    const ultimo = lotes.at(-1);
    return { numeroLote: "", cantidad: 1, costoUnitario: ultimo?.costoUnitario ?? 0, costoManual: ultimo?.costoManual, concepto: ultimo?.concepto };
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

  /**
   * Agrega el producto con 1 renglón de lote. Si ya estaba: escanearlo otra vez es otra pieza, y
   * elegirlo de la lista es otro renglón. Se compara por `documentId`: el `id` cambia al guardarlo.
   */
  function handleAddProduct(product: ProductType, escaneado: boolean) {
    const actual = items.find((i) => i.product === product.documentId);
    if (!actual) void cargarCostos(product.documentId);
    if (escaneado && actual?.lotes.at(-1)?.concepto) {
      toast.info("Ya viene en la factura", { description: `${product.productName}: ${itemQuantity(actual)} pieza(s). No se sumó otra.` });
    }
    setItems((prev) => {
      const previo = prev.find((i) => i.product === product.documentId);
      if (!previo) {
        const item = itemDesdeProducto(product);
        return [...prev, { ...item, lotes: [{ numeroLote: "", cantidad: 1, costoUnitario: product.priceMember ?? 0 }] }];
      }
      const ultimo = previo.lotes.at(-1);
      // Con número de lote ya puesto no se sabe si la pieza es del mismo: va en otro renglón. Y la
      // cantidad que puso la factura no se aumenta por escanear la caja para revisarla.
      if (escaneado && ultimo?.concepto) return prev;
      const lotes =
        escaneado && ultimo && !ultimo.numeroLote.trim()
          ? previo.lotes.map((l) => (l === ultimo ? { ...l, cantidad: l.cantidad + 1 } : l))
          : [...previo.lotes, nuevoLote(previo.lotes)];
      return prev.map((i) => (i === previo ? { ...i, lotes } : i));
    });
  }

  function handleChangeIva(idx: number, value: "iva8" | "iva16" | "exento") {
    updateItem(idx, { iva: value, ivaDeFactura: false });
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

      let compraDocId = compraGuardada;
      if (!compraDocId) {
        let uploadId: number | undefined;
        if (file) {
          setAvance("Subiendo la factura…");
          uploadId = await postUpload(file);
        }
        setAvance("Guardando la compra…");
        // El UUID en las notas es lo que después permite saber que esta factura ya se capturó.
        const notasCompra = [
          notas.trim(),
          factura ? `Factura ${[factura.folio, `CFDI ${factura.uuid}`].filter(Boolean).join(" · ")}` : "",
        ]
          .filter(Boolean)
          .join("\n");
        compraDocId = await postCompra(
          {
            opKey: opKey.current,
            fecha: new Date().toISOString(),
            total,
            operador,
            estado: "registrada",
            ...(notasCompra ? { notas: notasCompra } : {}),
            ...(proveedorDocId ? { proveedor: proveedorDocId } : {}),
            ...(destino !== DESTINO_BODEGA ? { destination_pharmacy: destino } : {}),
            items: compraItems,
          },
          uploadId
        );
        setCompraGuardada(compraDocId);
        if (factura) {
          recordarRelaciones(
            factura.emisorRfc,
            proveedorDocId,
            items.flatMap((i) => i.lotes.flatMap((l) => (l.concepto ? [{ clave: l.concepto.clave, product: i.product }] : [])))
          );
        }
      }

      // Stock y lotes los ingresa el servidor, en una transacción, al destino de la compra
      // (a la bodega mientras el stock por farmacia no esté activo). Si falla queda en la cola;
      // el backend no ingresa dos veces la misma compra.
      setAvance("Ingresando el inventario…");
      const stock = await runOrQueue("purchase", compraDocId, "Compra");

      // Costo y tasa de IVA del catálogo: siguen por el PUT normal del producto.
      // La compra ya está guardada: un fallo aquí se avisa, pero no puede dejar el diálogo abierto
      // con error, porque al volver a confirmar se registraba otra compra igual.
      // Solo los que cambian: cada guardado tarda varios segundos y antes se hacían todos, uno por uno.
      const porGuardar = items.flatMap((item) => {
        const cambios = cambiosDeProducto(item);
        return cambios ? [{ item, cambios }] : [];
      });
      const sinActualizar: string[] = [];
      let motivo = "";
      let guardados = 0;
      const avanzar = () => setAvance(`Actualizando productos: ${guardados} de ${porGuardar.length}…`);
      if (porGuardar.length > 0) avanzar();
      const porReintentar: typeof porGuardar = [];
      await enParalelo(porGuardar, GUARDADOS_A_LA_VEZ, async (p) => {
        try {
          await patchProduct(p.item.product, p.cambios);
          guardados++;
          avanzar();
        } catch {
          porReintentar.push(p);
        }
      });
      // Segundo intento de uno en uno: escribe los mismos valores, así que repetirlo no daña nada.
      for (const p of porReintentar) {
        try {
          await patchProduct(p.item.product, p.cambios);
          guardados++;
          avanzar();
        } catch (err) {
          sinActualizar.push(p.item.productName);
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

      borrarBorrador();
      onCompraComplete();
      resetDialog();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al registrar la compra");
    } finally {
      setAvance(null);
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent
        className="max-h-[95vh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl"
        aria-describedby={undefined}
        // Un clic fuera o un Escape no cierran: se perdía de vista la captura a media factura.
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Nueva Compra</DialogTitle>
        </DialogHeader>

        {hayCaptura && !loading && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-1.5 text-xs">
            <span>
              {compraGuardada
                ? "Esta compra ya se guardó. Falta terminar de ingresar el inventario o los precios."
                : retomada
                  ? "Retomaste la captura que tenías pendiente."
                  : "La captura se guarda sola en esta computadora."}
            </span>
            {!compraGuardada &&
              (descartando ? (
                <span className="flex items-center gap-1.5">
                  ¿Borrar todo lo capturado?
                  <Button type="button" variant="destructive" size="sm" className="h-6 text-xs" onClick={handleDescartar}>
                    Sí, borrar
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setDescartando(false)}>
                    No
                  </Button>
                </span>
              ) : (
                <button type="button" className="text-destructive hover:underline" onClick={() => setDescartando(true)}>
                  Empezar de cero
                </button>
              ))}
          </div>
        )}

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
            onFileChange={handleFileChange}
            factura={factura}
            leyendoFactura={leyendoFactura}
            archivoPerdido={archivoPerdido}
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
            factura={factura}
            pendientes={pendientes}
            sugerencias={sugerencias}
            onAsignarPendiente={handleAsignarPendiente}
            onOmitirPendiente={(p) => setPendientes((prev) => prev.filter((x) => x.id !== p.id))}
            onNoEsProducto={handleNoEsProducto}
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
            archivoPerdido={archivoPerdido}
            notas={notas}
            items={items}
            total={total}
            loading={loading}
            avance={avance}
            factura={factura}
            yaGuardada={compraGuardada !== null}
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
