"use client";

import { Search } from "lucide-react";
import { SearchBar } from "@/components/search-bar";
import { CategoryFilter } from "@/components/category-filter";
import { DrugTypeFilter, type DrugTypeFilterValue } from "@/components/drug-type-filter";
import { ProductGrid } from "@/components/product-grid";
import { SortMenu } from "@/components/sort-menu";
import { Stethoscope } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";
import {
  gridMode,
  PRODUCT_SORT_OPTIONS,
  SERVICE_SORT_OPTIONS,
  type SortState,
} from "@/lib/grid-sort";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { ProductType, GridItem } from "@/types/product";
import { CategoryType } from "@/types/category";

interface ProductSidebarProps {
  products: ProductType[];
  filteredItems: GridItem[];
  serviceRateCount: number;
  categories: CategoryType[];
  loading: boolean;
  error: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  barcode: string;
  onBarcodeChange: (value: string) => void;
  selectedCategory: string;
  onSelectCategory: (value: string) => void;
  drugType: DrugTypeFilterValue;
  onDrugTypeChange: (value: DrugTypeFilterValue) => void;
  /** Solo productos con existencia en la farmacia de la caja. */
  soloConStock: boolean;
  onSoloConStockChange: (value: boolean) => void;
  /** Productos que la búsqueda encontró pero "Con stock" dejó fuera. */
  ocultosSinStock: number;
  /** Filtros que no están como al abrir el POS; con 0 no sale "Quitar filtros". */
  filtrosActivos: number;
  onQuitarFiltros: () => void;
  onItemClick: (item: GridItem) => void;
  productSort: SortState;
  onProductSortChange: (next: SortState) => void;
  serviceSort: SortState;
  onServiceSortChange: (next: SortState) => void;
}

export function ProductSidebar({
  products,
  filteredItems,
  serviceRateCount,
  categories,
  loading,
  error,
  search,
  onSearchChange,
  barcode,
  onBarcodeChange,
  selectedCategory,
  onSelectCategory,
  drugType,
  onDrugTypeChange,
  soloConStock,
  onSoloConStockChange,
  ocultosSinStock,
  filtrosActivos,
  onQuitarFiltros,
  onItemClick,
  productSort,
  onProductSortChange,
  serviceSort,
  onServiceSortChange,
}: ProductSidebarProps) {
  const { mostrarMenuProductos, mostrarMenuConsultas } = gridMode(
    selectedCategory,
    productSort,
    serviceSort
  );
  const { toggleSidebar } = useSidebar();

  return (
    <Sidebar
      side="left"
      variant="sidebar"
      collapsible="icon"
      className="border-r"
      style={{
        top: "var(--navbar-height, 3.5rem)",
        height: "calc(100svh - var(--navbar-height, 3.5rem))",
        bottom: "auto",
      }}
    >
      {/* Icon - only visible when collapsed */}
      <SidebarContent className="hidden items-center py-4 group-data-[collapsible=icon]:flex">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Buscar productos"
              onClick={toggleSidebar}
            >
              <Search className="ml-2" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarContent>

      {/* Full panel - hidden when collapsed */}
      <SidebarHeader className="gap-3 p-4 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Productos</h2>
          <SidebarTrigger />
        </div>
        <SearchBar
          search={search}
          onSearchChange={onSearchChange}
          barcode={barcode}
          onBarcodeChange={onBarcodeChange}
        />
        {/* Las consultas no son de patente ni genéricas: con ellas a la vista se deshabilita.
            No se oculta: va arriba de las categorías y ocultarlo las haría brincar al clic. */}
        <DrugTypeFilter
          products={products}
          selectedCategory={selectedCategory}
          selected={drugType}
          onSelect={onDrugTypeChange}
          disabled={selectedCategory === "consultas"}
        />
        <CategoryFilter
          categories={categories}
          products={products}
          serviceRateCount={serviceRateCount}
          selected={selectedCategory}
          onSelect={onSelectCategory}
        />
      </SidebarHeader>

      <SidebarContent className="px-4 pb-4 group-data-[collapsible=icon]:hidden">
        <ProductGrid
          items={filteredItems}
          loading={loading}
          error={error}
          onItemClick={onItemClick}
          filterKey={`${search}|${barcode}|${selectedCategory}|${drugType}|${soloConStock}`}
          controls={
            <>
              {/* Va donde hay productos a la vista, igual que su menú de orden. */}
              {mostrarMenuProductos && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                  <Switch size="sm" checked={soloConStock} onCheckedChange={onSoloConStockChange} />
                  Con stock
                </label>
              )}
              {/* Con una búsqueda, que no parezca que el producto no existe: se dice cuántos
                  quedaron fuera por no tener stock y se pueden mostrar con un clic. */}
              {mostrarMenuProductos && soloConStock && search.trim() !== "" && ocultosSinStock > 0 && (
                <button
                  type="button"
                  onClick={() => onSoloConStockChange(false)}
                  className="text-xs text-primary underline-offset-2 hover:underline"
                >
                  +{ocultosSinStock} sin stock
                </button>
              )}
              {/* Solo se pinta el menú del tipo que está a la vista: un orden
                  que no ordena nada visible solo confunde. */}
              {mostrarMenuProductos && (
                <SortMenu
                  defaultLabel="Mezclado"
                  defaultItemLabel="Mezclado con consultas"
                  sortedPrefix="Solo productos"
                  options={PRODUCT_SORT_OPTIONS}
                  value={productSort}
                  onChange={onProductSortChange}
                />
              )}
              {/* Con Patente / Genéricos activo no hay consultas en el grid. */}
              {mostrarMenuConsultas && drugType === "todos" && (
                <SortMenu
                  defaultLabel="Consultas"
                  defaultItemLabel="Mezclado con productos"
                  sortedPrefix="Solo consultas"
                  options={SERVICE_SORT_OPTIONS}
                  value={serviceSort}
                  onChange={onServiceSortChange}
                  icon={<Stethoscope className="h-3.5 w-3.5" />}
                />
              )}
              {/* Al final de los controles y solo si hay algo puesto: regresa el grid a como
                  arranca. El número avisa que hay filtros aunque no estén a la vista. */}
              {filtrosActivos > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onQuitarFiltros}
                  className="h-7 gap-1.5 px-2 text-xs font-normal text-primary hover:text-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Quitar filtros
                  <span className="rounded-full bg-primary/10 px-1.5 tabular-nums">{filtrosActivos}</span>
                </Button>
              )}
            </>
          }
        />
      </SidebarContent>
    </Sidebar>
  );
}
