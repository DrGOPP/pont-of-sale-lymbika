"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ProductSidebar } from "@/components/product-sidebar";
import { type DrugTypeFilterValue } from "@/components/drug-type-filter";
import { CartPanel } from "@/components/cart-panel";
import { LoteSelectorDialog } from "@/components/lote-selector-dialog";
import { RecetasConsulta } from "@/components/recetas-consulta";
import { postSurtirReceta, type RecetaConsulta } from "@/api/recetasConsulta";
import { huellaReceta, type RecetaEnCarrito } from "@/lib/receta-vigente";
import { getSellableLots, toSelectedLot } from "@/lib/lotes";
import { InventoryLotOnProduct } from "@/types/product";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { useGetProducts } from "@/api/getProducts";
import { flushPendingStock } from "@/lib/pending-stock";
import { isPerPharmacy, localStock } from "@/lib/stock";
import { useGetCategories } from "@/api/getCategories";
import { useGetServiceRates } from "@/api/getServiceRates";
import { ProductType, GridItem } from "@/types/product";

// Cada bloque contiene una sola variante de GridItem; el tipo estrecho es lo que
// deja ordenarlos con su comparador sin comprobar el discriminante en cada paso.
type ProductGridItem = Extract<GridItem, { type: "product" }>;
type ServiceGridItem = Extract<GridItem, { type: "service" }>;
import { Unauthorized } from "@/components/unauthorized";
import { useForbidden } from "@/lib/forbidden-context";
import { getUser } from "@/lib/auth";
import { useCaja } from "@/lib/caja-context";
import { AperturaCajaDialog } from "@/components/apertura-caja-dialog";
import { ResumenCierreScreen } from "@/components/resumen-cierre-screen";
import { Loader2 } from "lucide-react";
import { useMultiCart, MAX_CARTS } from "@/hooks/useMultiCart";
import { normalize } from "@/lib/search";
import { serviciosDeFarmacia } from "@/lib/servicios-farmacia";
import {
  compareProducts,
  compareServices,
  DEFAULT_SORT,
  esCategoriaServicio,
  gridMode,
  SIN_ORDEN,
  type SortState,
} from "@/lib/grid-sort";

export default function Home() {
  const router = useRouter();
  const {
    caja, loading: loadingCaja, refetch: refetchCaja, pharmacyId, setPharmacyId, cierreResumen,
    cambiandoFarmacia, setCambiandoFarmacia, consultasFarmacia,
  } = useCaja();

  // El catálogo trae el stock y los lotes de la farmacia de la caja.
  const { result: fetchedProducts, loading: loadingProducts, error: errorProducts } = useGetProducts({
    pharmacyDocId: caja?.pharmacy?.documentId ?? null,
    enabled: !loadingCaja,
  });

  // Movimientos de inventario que quedaron pendientes (se registró la venta pero falló el
  // descuento): se reintentan al abrir el POS. El backend no los aplica dos veces.
  useEffect(() => {
    flushPendingStock().then(({ done, remaining }) => {
      if (done > 0) toast.success(`${done} movimiento(s) de inventario pendientes aplicados`);
      const rechazados = remaining.filter((r) => r.permanent);
      if (rechazados.length > 0) {
        toast.error(`${rechazados.length} movimiento(s) de inventario rechazados por el servidor`, {
          description: rechazados.map((r) => `${r.label}: ${r.lastError ?? "error"}`).join(" · "),
        });
      }
    });
  }, []);
  const { result: categories } = useGetCategories();
  const { result: todasLasConsultas } = useGetServiceRates("consultation");
  const { result: todosLosEstudios } = useGetServiceRates("study");
  const { consultas, estudios } = useMemo(
    () => serviciosDeFarmacia(todasLasConsultas, todosLosEstudios, consultasFarmacia),
    [todasLasConsultas, todosLosEstudios, consultasFarmacia]
  );
  const [products, setProducts] = useState<ProductType[]>([]);

  useEffect(() => { setProducts(fetchedProducts); }, [fetchedProducts]);

  const { setForbidden } = useForbidden();
  useEffect(() => { if (!getUser()) router.replace("/login"); }, [router]);
  useEffect(() => { if (errorProducts === "403") setForbidden(true); }, [errorProducts, setForbidden]);

  const [search, setSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");
  const [drugType, setDrugType] = useState<DrugTypeFilterValue>("todos");
  // Encendido por defecto: en el mostrador lo útil es lo que hay en esta sucursal.
  const [soloConStock, setSoloConStock] = useState(true);
  const [pendingLot, setPendingLot] = useState<{ cartId: number; product: ProductType } | null>(null);
  const [productSort, setProductSort] = useState<SortState>(DEFAULT_SORT);
  const [serviceSort, setServiceSort] = useState<SortState>(DEFAULT_SORT);

  // Elegir un orden apaga el del otro tipo. Sin esto quedaría un orden olvidado
  // que se reactivaría solo al volver a "Mezclado", cambiando la vista sin que
  // nadie lo haya pedido.
  function cambiarOrdenProductos(next: SortState) {
    setProductSort(next);
    if (next.field !== SIN_ORDEN) setServiceSort(DEFAULT_SORT);
  }

  function cambiarOrdenConsultas(next: SortState) {
    setServiceSort(next);
    if (next.field !== SIN_ORDEN) setProductSort(DEFAULT_SORT);
  }

  // Patente / Genéricos deja fuera las consultas: un orden de "solo consultas" activo dejaría
  // el grid vacío, así que se apaga. Y al ir a Consultas o Estudios el filtro no aplica.
  function cambiarDrugType(next: DrugTypeFilterValue) {
    setDrugType(next);
    if (next !== "todos") setServiceSort(DEFAULT_SORT);
  }

  function cambiarCategoria(next: string) {
    setSelectedCategory(next);
    if (esCategoriaServicio(next)) setDrugType("todos");
  }

  // Cuántos filtros del grid no están como al abrir el POS. Los cajeros reportaban "no salen
  // productos" cuando era una combinación de filtros olvidada; el botón "Quitar filtros" sale
  // con este número para que se note que hay algo puesto.
  const filtrosActivos = [
    search.trim() !== "",
    barcode.trim() !== "",
    selectedCategory !== "todos",
    drugType !== "todos",
    !soloConStock,
    productSort.field !== SIN_ORDEN,
    serviceSort.field !== SIN_ORDEN,
  ].filter(Boolean).length;

  /** Regresa el grid a como arranca: sin búsqueda ni categoría, Todos, "Con stock" y Mezclado. */
  function quitarFiltros() {
    setSearch("");
    setBarcode("");
    setSelectedCategory("todos");
    setDrugType("todos");
    setSoloConStock(true);
    setProductSort(DEFAULT_SORT);
    setServiceSort(DEFAULT_SORT);
  }

  const {
    carts, activeCartId, setActiveCartId,
    sidebarOpen, setSidebarOpen, sidebarWidth,
    addToCartOf, updateQuantityOf, removeItemOf,
    updateItemPriceOf, updateItemImpuestoOf, clearCartOf, setPriceModeOf,
    addCart, removeCart, handleSaleComplete, refreshCartProducts,
  } = useMultiCart(setProducts);

  // Solo con el catálogo recién traído, no con `products`: ese cambia en cada venta y
  // el carrito ya se vació para entonces.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { refreshCartProducts(fetchedProducts); }, [fetchedProducts]);

  // Índice de búsqueda del catálogo. Se construye sobre `fetchedProducts` y no
  // sobre `products`: vender solo cambia el stock, los nombres no, así que el
  // índice sobrevive a cada venta en lugar de rehacerse.
  const productSearchIndex = useMemo(() => {
    const index = new Map<number, { nombre: string; sal: string; barcode: string }>();
    for (const p of fetchedProducts) {
      index.set(p.id, {
        nombre: normalize(p.productName),
        sal: normalize(p.sal ?? ""),
        barcode: (p.barCode ?? "").toLowerCase(),
      });
    }
    return index;
  }, [fetchedProducts]);

  const serviceSearchIndex = useMemo(() => {
    const index = new Map<number, { nombre: string; doctor: string }>();
    for (const sr of [...consultas, ...estudios]) {
      if (!sr.medical_service) continue;
      index.set(sr.id, {
        nombre: normalize(sr.medical_service.name),
        doctor: normalize(sr.doctor?.doctorName ?? ""),
      });
    }
    return index;
  }, [consultas, estudios]);

  const { items: filteredItems, ocultosSinStock } = useMemo(() => {
    // Lo único que se normaliza por pulsación es el término tecleado.
    const term = normalize(search);
    const barcodeTerm = barcode.toLowerCase();

    const { soloProductos, soloConsultas } = gridMode(selectedCategory, productSort, serviceSort);

    // Productos que pasan los demás filtros pero "Con stock" deja fuera: con una búsqueda se
    // avisa cuántos son, para que el cajero no crea que el producto no existe.
    let ocultosSinStock = 0;
    // Con código de barras no aplica: el producto está en la mano del cajero, y se permite
    // vender en negativo (el stock del sistema puede ir atrasado).
    const filtrarStock = soloConStock && !barcodeTerm;

    const productItems: ProductGridItem[] = esCategoriaServicio(selectedCategory) || soloConsultas
      ? []
      : products
          .filter((p) => {
            const idx = productSearchIndex.get(p.id);
            const matchesSearch =
              !term || !!idx && (idx.nombre.includes(term) || idx.sal.includes(term));
            const matchesBarcode =
              !barcodeTerm || !!idx && idx.barcode.includes(barcodeTerm);
            const matchesCategory =
              selectedCategory === "todos" || p.category?.slug === selectedCategory;
            const matchesDrugType = drugType === "todos" || p.drug_type === drugType;
            if (!(matchesSearch && matchesBarcode && matchesCategory && matchesDrugType)) return false;
            // El stock de la farmacia de la caja (o el total en modo sin farmacia).
            if (filtrarStock && localStock(p) <= 0) {
              ocultosSinStock++;
              return false;
            }
            return true;
          })
          .map((p) => ({ type: "product" as const, data: p }));

    if (soloProductos) {
      productItems.sort((a, b) => compareProducts(a.data, b.data, productSort));
    }

    // Los estudios son una lista larga (152 en RC Farma): fuera de su categoría solo salen al
    // buscar, y no con el orden "Solo consultas".
    const servicios =
      selectedCategory === "estudios" ? estudios
      : selectedCategory === "consultas" ? consultas
      : selectedCategory !== "todos" ? []
      : term && !soloConsultas ? [...consultas, ...estudios]
      : consultas;

    // Los servicios no son de patente ni genéricos: con ese filtro activo no salen.
    const serviceItems: ServiceGridItem[] = !soloProductos && drugType === "todos"
      ? servicios
          .filter((sr) => {
            if (!sr.medical_service) return false;
            const idx = serviceSearchIndex.get(sr.id);
            return !term || !!idx && (idx.nombre.includes(term) || idx.doctor.includes(term));
          })
          .map((sr) => ({ type: "service" as const, data: sr }))
      : [];

    if (serviceSort.field !== SIN_ORDEN) {
      serviceItems.sort((a, b) => compareServices(a.data, b.data, serviceSort));
    }

    // Los medicamentos mandan: las consultas van siempre detrás. Para llegar a
    // ellas se teclea el término completo ("dr " con espacio, "consulta"), que
    // deja pocos productos casando y las sube a la primera página.
    const items: GridItem[] = [...productItems, ...serviceItems];
    return { items, ocultosSinStock };
  }, [products, consultas, estudios, search, barcode, selectedCategory, drugType, soloConStock, productSearchIndex, serviceSearchIndex, productSort, serviceSort]);

  // Selección condicional de lote al agregar:
  //  - 0 lotes vendibles → agregar directo, se vende solo por stock_central (producto aún sin lotear).
  //  - 1 lote vendible   → auto-seleccionar.
  //  - varios            → abrir el picker para que el cajero elija.
  function addProductWithLot(cartId: number, product: ProductType) {
    // Avisar pero permitir: sin stock en la farmacia se vende igual y queda en negativo, que se
    // corrige después con un traspaso o un ajuste.
    if (isPerPharmacy(product) && localStock(product) <= 0) {
      toast.warning(`${product.productName}: sin stock en esta farmacia`, {
        description: `Stock registrado: ${localStock(product)}. La venta quedará en negativo.`,
      });
    }
    const lots = getSellableLots(product);
    if (lots.length === 0) {
      addToCartOf(cartId, { type: "product", product, quantity: 1 });
      return;
    }
    if (lots.length === 1) {
      addToCartOf(cartId, { type: "product", product, quantity: 1, selectedLot: toSelectedLot(lots[0]) });
      return;
    }
    setPendingLot({ cartId, product });
  }

  function handleLotPicked(lot: InventoryLotOnProduct) {
    if (!pendingLot) return;
    addToCartOf(pendingLot.cartId, {
      type: "product",
      product: pendingLot.product,
      quantity: 1,
      selectedLot: toSelectedLot(lot),
    });
    setPendingLot(null);
  }

  // Receta del consultorio cargada en un carrito: al cobrar ese carrito se marca surtida.
  // Va en sessionStorage, igual que los carritos, para sobrevivir a ir al admin y volver.
  const [recetaPorCarrito, setRecetaPorCarrito] = useState<Record<number, RecetaEnCarrito>>({});
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("pos:recetas-carrito");
      if (raw) setRecetaPorCarrito(JSON.parse(raw) as Record<number, RecetaEnCarrito>);
    } catch {
      // Sin storage: la receta se surte igual, solo no se marca sola si se recarga la página.
    }
  }, []);
  function guardarRecetas(next: Record<number, RecetaEnCarrito>) {
    setRecetaPorCarrito(next);
    try {
      sessionStorage.setItem("pos:recetas-carrito", JSON.stringify(next));
    } catch {
      // Ver arriba.
    }
  }

  /**
   * Mete la receta al carrito activo: cada producto del catálogo con su cantidad y el lote
   * que vence primero (FEFO), y la consulta si el doctor pidió cobrarla aquí. Lo que no está
   * en el catálogo se avisa para que el cajero lo busque o lo sustituya.
   */
  function cargarReceta(receta: RecetaConsulta, cartId: number = activeCartId) {
    const faltan: string[] = [];
    for (const l of receta.lineas) {
      const product = l.producto ? products.find((p) => p.documentId === l.producto) : undefined;
      if (!product) {
        faltan.push(l.nombre);
        continue;
      }
      const lote = getSellableLots(product)[0];
      addToCartOf(cartId, { type: "product", product, quantity: l.cantidad, ...(lote ? { selectedLot: toSelectedLot(lote) } : {}) });
    }
    if (receta.consulta) {
      const serviceRate = todasLasConsultas.find((sr) => sr.documentId === receta.consulta);
      if (serviceRate) addToCartOf(cartId, { type: "service", serviceRate, quantity: 1 });
      else faltan.push("Consulta");
    }
    // La huella permite saber antes de cobrar si el doctor cambió la receta después de cargarla.
    guardarRecetas({ ...recetaPorCarrito, [cartId]: { id: receta.documentId, folio: receta.folio, huella: huellaReceta(receta) } });
    if (faltan.length) {
      toast.warning(`Receta ${receta.folio}: búscalos a mano`, { description: faltan.join(" · "), duration: 12000 });
    } else {
      toast.success(`Receta ${receta.folio} en el carrito`);
    }
  }

  function quitarReceta(cartId: number) {
    const { [cartId]: _, ...resto } = recetaPorCarrito;
    void _;
    guardarRecetas(resto);
  }

  /** El doctor cambió la receta: el carrito se vacía y se carga la versión nueva en el mismo carrito. */
  function recargarReceta(cartId: number, nueva: RecetaConsulta) {
    clearCartOf(cartId);
    cargarReceta(nueva, cartId);
  }

  function ventaCompletada(cartId: number, items: Parameters<typeof handleSaleComplete>[1], levels: Parameters<typeof handleSaleComplete>[2]) {
    const receta = recetaPorCarrito[cartId];
    if (receta) {
      const { [cartId]: _, ...resto } = recetaPorCarrito;
      void _;
      guardarRecetas(resto);
      postSurtirReceta(receta.id)
        .then(() => toast.success(`Receta ${receta.folio} marcada como surtida`))
        .catch(() => toast.warning(`La venta quedó, pero la receta ${receta.folio} no se marcó como surtida`));
    }
    handleSaleComplete(cartId, items, levels);
  }

  function handleItemClick(gridItem: GridItem) {
    if (gridItem.type === "product") {
      addProductWithLot(activeCartId, gridItem.data);
    } else {
      addToCartOf(activeCartId, { type: "service", serviceRate: gridItem.data, quantity: 1 });
    }
  }

  if (loadingCaja || loadingProducts) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (errorProducts === "403") {
    return <div className="flex h-screen flex-col"><Unauthorized /></div>;
  }

  if (!caja && cierreResumen) {
    return <ResumenCierreScreen data={cierreResumen} />;
  }

  function elegirFarmacia(pharmId: string) {
    setCambiandoFarmacia(false);
    setPharmacyId(pharmId);
    if (pharmId === pharmacyId) refetchCaja();
  }

  if (!caja) {
    return (
      <AperturaCajaDialog
        open={true}
        defaultPharmacyId={pharmacyId ?? undefined}
        onSuccess={elegirFarmacia}
      />
    );
  }

  // Cambio de sucursal con la caja abierta: la caja de la sucursal actual se queda abierta
  // (otra computadora puede seguir usándola). Los carritos traen productos y lotes de esta
  // farmacia, así que primero hay que cobrarlos o vaciarlos.
  const carritosConProductos = carts.some((c) => c.items.length > 0);

  return (
    <div className="flex h-full flex-col">
      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={(val) => { if (!val || carts.length < MAX_CARTS) setSidebarOpen(val); }}
        style={{ "--sidebar-width": sidebarWidth } as React.CSSProperties}
        className="min-h-0 flex-1 overflow-hidden"
      >
        <ProductSidebar
          products={products}
          filteredItems={filteredItems}
          serviceRateCount={consultas.length}
          estudiosCount={estudios.length}
          categories={categories}
          loading={loadingProducts}
          error={errorProducts}
          search={search}
          onSearchChange={setSearch}
          barcode={barcode}
          onBarcodeChange={setBarcode}
          selectedCategory={selectedCategory}
          onSelectCategory={cambiarCategoria}
          drugType={drugType}
          onDrugTypeChange={cambiarDrugType}
          soloConStock={soloConStock}
          onSoloConStockChange={setSoloConStock}
          filtrosActivos={filtrosActivos}
          onQuitarFiltros={quitarFiltros}
          ocultosSinStock={ocultosSinStock}
          onItemClick={handleItemClick}
          productSort={productSort}
          onProductSortChange={cambiarOrdenProductos}
          serviceSort={serviceSort}
          onServiceSortChange={cambiarOrdenConsultas}
        />

        <SidebarInset>
          <div className="relative flex h-full overflow-x-auto overflow-y-hidden">
            {carts.map((cart, index) => (
              <CartPanel
                key={cart.id}
                cartNumber={index + 1}
                items={cart.items}
                priceMode={cart.priceMode}
                isActive={cart.id === activeCartId}
                products={products}
                onAddProduct={(p) => addProductWithLot(cart.id, p)}
                onUpdateQuantity={(key, delta) => updateQuantityOf(cart.id, key, delta)}
                onRemoveItem={(key) => removeItemOf(cart.id, key)}
                onUpdatePrice={(key, price) => updateItemPriceOf(cart.id, key, price)}
                onUpdateImpuesto={(key, impuesto) => updateItemImpuestoOf(cart.id, key, impuesto)}
                onClear={() => clearCartOf(cart.id)}
                onSetPriceMode={(mode) => setPriceModeOf(cart.id, mode)}
                onSaleComplete={(items, levels) => ventaCompletada(cart.id, items, levels)}
                receta={recetaPorCarrito[cart.id]}
                onQuitarReceta={() => quitarReceta(cart.id)}
                onRecargarReceta={(nueva) => recargarReceta(cart.id, nueva)}
                onClose={carts.length > 1 ? () => removeCart(cart.id) : undefined}
                onActivate={() => setActiveCartId(cart.id)}
                onAddCart={index === carts.length - 1 && carts.length < MAX_CARTS ? addCart : undefined}
              />
            ))}
          </div>
        </SidebarInset>
      </SidebarProvider>

      <RecetasConsulta pharmacyDocId={caja.pharmacy?.documentId ?? null} onCargar={cargarReceta} />

      <LoteSelectorDialog
        product={pendingLot?.product ?? null}
        open={pendingLot !== null}
        onSelect={handleLotPicked}
        onClose={() => setPendingLot(null)}
      />

      {cambiandoFarmacia && (
        <AperturaCajaDialog
          open={true}
          currentPharmacyId={caja.pharmacy?.documentId}
          bloqueo={
            carritosConProductos
              ? "Tienes productos en los carritos. Cóbralos o vacíalos antes de cambiar de sucursal: sus lotes y existencias son de esta farmacia."
              : undefined
          }
          onSuccess={elegirFarmacia}
          onCancel={() => setCambiandoFarmacia(false)}
        />
      )}
    </div>
  );
}