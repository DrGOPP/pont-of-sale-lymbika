"use client";

import { useState, useMemo } from "react";
import { type DateRange } from "react-day-picker";
import { BadgePercent, Building2, Download, Tags } from "lucide-react";
import { tarifaDeVenta } from "@/lib/tarifas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SaleDetailDialog } from "@/components/admin/sale-detail-dialog";
import { PeriodFilter } from "@/components/admin/period-filter";
import { TablePagination } from "@/components/admin/table-pagination";
import { FechaHora } from "@/components/admin/fecha-hora";
import { ResumenCifra, ResumenTabla } from "@/components/admin/resumen-tabla";
import { PagoBadges } from "@/components/admin/pago-badges";
import { DispensedLot, VentaItemType, VentaType } from "@/types/venta";
import { normalize } from "@/lib/search";
import { lineLots } from "@/lib/venta-lotes";
import { useMembershipName } from "@/api/getSiteConfig";
import { TODAS, TODOS, useFiltrosIniciales } from "@/hooks/useFiltrosIniciales";
import { ventaPagoPartes } from "@/lib/checkout-math";
import { inRange, resolveRange, type Period } from "@/lib/date-range";
import { csvStamp, downloadCSV } from "@/lib/csv";
import { fmtFolio, fmtMoney } from "@/lib/format";
import { PERMISO_EXPORTAR_CSV, usePermisos } from "@/lib/permisos-context";
import { SucursalFilter, type SucursalOpcion } from "@/components/admin/sucursal-filter";

const PAGE_SIZE = 20;
const DEFAULT_PERIOD: Period = "hoy";

const ESTADO_LABEL: Record<VentaType["estado"], string> = {
  completada: "Completada",
  cancelada: "Cancelada",
};

/** Texto de una línea contra el que se busca: producto y número de lote, ya normalizados. */
function lineHaystack(item: VentaItemType): string {
  // Los lotes reales y también el elegido: si difieren, la venta se encuentra por cualquiera.
  const lots = lineLots(item).lots.map((l) => l.lotNumber ?? "");
  return normalize([item.productName ?? "", item.lotNumber ?? "", ...lots].join("\n"));
}

/**
 * Porciones de la línea a mostrar en "Coincide": las de los lotes que casan con la búsqueda, o
 * todas si lo que casó fue el nombre del producto.
 */
function matchingLots(item: VentaItemType, term: string): DispensedLot[] {
  const { lots } = lineLots(item);
  const hits = lots.filter((l) => l.lotNumber && normalize(l.lotNumber).includes(term));
  return hits.length ? hits : lots;
}

/**
 * Cómo se interpreta lo tecleado. Solo dígitos → folio, pero también producto o lote, porque
 * hay números de lote puramente numéricos. Con `#` delante → solo folio.
 */
function parseSearch(raw: string): { folio: string | null; term: string | null } {
  const t = raw.trim();
  if (!t) return { folio: null, term: null };
  if (t.startsWith("#")) return { folio: t.slice(1), term: null };
  return { folio: /^\d+$/.test(t) ? t : null, term: normalize(t) };
}

interface SalesTableProps {
  ventas: VentaType[];
  /** Sin Pos-admin → verTodasSucursales: el filtro de sucursal se muestra fijo en esta. */
  sucursalFija?: SucursalOpcion | null;
}

export function SalesTable({ ventas, sucursalFija }: SalesTableProps) {
  const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD);
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [search, setSearch] = useState("");
  const [estadoFilter, setEstadoFilter] = useState(TODOS);
  const [page, setPage] = useState(1);
  const [selectedVenta, setSelectedVenta] = useState<VentaType | null>(null);
  const membershipName = useMembershipName();

  function handlePeriod(p: Period) { setPeriod(p); setDateRange(undefined); setPage(1); }
  function handleSearch(v: string) { setSearch(v); setPage(1); }
  function handlePharmacy(v: string) { setPharmacyFilter(v); setPage(1); }
  function handleOperador(v: string) { setOperadorFilter(v); setPage(1); }
  function handleEstado(v: string) { setEstadoFilter(v); setPage(1); }

  function handleDateRange(range: DateRange | undefined) {
    setDateRange(range);
    if (range?.from) setPeriod("custom");
    setPage(1);
  }

  function clearDateRange() {
    setDateRange(undefined);
    setPeriod(DEFAULT_PERIOD);
    setPage(1);
  }

  const operadores = useMemo(
    () => Array.from(new Set(ventas.map((v) => v.operador).filter(Boolean))).sort(),
    [ventas]
  );

  const pharmacias = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of ventas) {
      const p = v.pharmacies?.[0];
      if (p?.documentId) map.set(p.documentId, p.nombre);
    }
    return Array.from(map, ([documentId, nombre]) => ({ documentId, nombre }));
  }, [ventas]);

  const { operadorFilter, pharmacyFilter, setOperadorFilter, setPharmacyFilter } =
    useFiltrosIniciales(operadores, pharmacias);

  // Se normaliza una vez por carga y no en cada pulsación: son hasta 5000 ventas con sus líneas.
  const lineIndex = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const v of ventas) map.set(v.id, (v.venta ?? []).map(lineHaystack));
    return map;
  }, [ventas]);

  const { folio: folioQuery, term: termQuery } = parseSearch(search);

  /** Líneas de la venta que coinciden con el producto o lote buscado. */
  function matchingLines(v: VentaType): VentaItemType[] {
    if (!termQuery) return [];
    const hay = lineIndex.get(v.id) ?? [];
    return (v.venta ?? []).filter((_, i) => hay[i]?.includes(termQuery));
  }

  const range = useMemo(() => resolveRange(period, dateRange), [period, dateRange]);

  const filteredVentas = useMemo(
    () =>
      ventas.filter((v) => {
        if (!inRange(v.fecha, range)) return false;
        if (operadorFilter !== TODOS && v.operador !== operadorFilter) return false;
        if (pharmacyFilter !== TODAS && v.pharmacies?.[0]?.documentId !== pharmacyFilter) return false;
        if (estadoFilter !== TODOS && v.estado !== estadoFilter) return false;
        if (folioQuery === null && termQuery === null) return true;
        return (
          (folioQuery !== null && fmtFolio(v.id).includes(folioQuery)) ||
          (termQuery !== null && (lineIndex.get(v.id) ?? []).some((h) => h.includes(termQuery)))
        );
      }),
    [ventas, range, operadorFilter, pharmacyFilter, estadoFilter, folioQuery, termQuery, lineIndex]
  );

  // Las canceladas se listan pero no suman, igual que en los reportes.
  const resumen = useMemo(() => {
    const completadas = filteredVentas.filter((v) => v.estado === "completada");
    return {
      completadas: completadas.length,
      canceladas: filteredVentas.length - completadas.length,
      total: completadas.reduce((sum, v) => sum + v.total, 0),
    };
  }, [filteredVentas]);

  const totalPages = Math.max(1, Math.ceil(filteredVentas.length / PAGE_SIZE));
  const paginatedVentas = filteredVentas.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function tarifa(v: VentaType): string {
    if (v.esProveedor) return "Proveedor";
    const extra = tarifaDeVenta(v);
    if (extra) return extra.nombre;
    if (v.esMembresia) return membershipName;
    return "Mostrador";
  }

  // Los botones de CSV solo con la casilla Pos-admin → exportarCSV.
  const puedeCSV = usePermisos().puede(PERMISO_EXPORTAR_CSV);

  function exportCSV() {
    downloadCSV(
      `ventas_${csvStamp(range.from, range.to)}.csv`,
      ["Folio", "Fecha", "Sucursal", "Operador", "Piezas", "Método", "Tarifa", "Subtotal", "IVA", "Total", "Estado"],
      filteredVentas.map((v) => [
        fmtFolio(v.id),
        new Date(v.fecha).toLocaleString("es-MX"),
        v.pharmacies?.[0]?.nombre ?? "",
        v.operador ?? "",
        (v.venta ?? []).reduce((sum, item) => sum + item.quantity, 0),
        ventaPagoPartes(v).map((p) => p.label).join(" + "),
        tarifa(v),
        (v.subtotal ?? 0).toFixed(2),
        (v.iva ?? 0).toFixed(2),
        v.total.toFixed(2),
        ESTADO_LABEL[v.estado],
      ])
    );
  }

  const colCount = termQuery ? 9 : 8;

  return (
    <div className="space-y-4">
      <PeriodFilter
        period={period}
        dateRange={dateRange}
        onPeriodChange={handlePeriod}
        onDateRangeChange={handleDateRange}
        onClear={clearDateRange}
      >
        <Input
          placeholder="Folio, producto o lote"
          value={search}
          onChange={(e) => handleSearch(e.target.value)}
          className="w-56"
        />
        <SucursalFilter pharmacias={pharmacias} value={pharmacyFilter} onChange={handlePharmacy} fija={sucursalFija} />
        <Select value={operadorFilter} onValueChange={handleOperador}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Operador" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los operadores</SelectItem>
            {operadores.map((op) => (
              <SelectItem key={op} value={op}>
                {op}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={estadoFilter} onValueChange={handleEstado}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los estados</SelectItem>
            <SelectItem value="completada">{ESTADO_LABEL.completada}</SelectItem>
            <SelectItem value="cancelada">{ESTADO_LABEL.cancelada}</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto">
          {puedeCSV && (
            <Button variant="outline" onClick={exportCSV} disabled={filteredVentas.length === 0}>
              <Download className="mr-1.5 h-4 w-4" />
              CSV
            </Button>
          )}
        </div>
      </PeriodFilter>

      <ResumenTabla>
        <ResumenCifra>{resumen.completadas}</ResumenCifra> {resumen.completadas === 1 ? "venta" : "ventas"} · Total:{" "}
        <ResumenCifra>{fmtMoney(resumen.total)}</ResumenCifra>
        {resumen.canceladas > 0 &&
          ` · ${resumen.canceladas} cancelada${resumen.canceladas !== 1 ? "s" : ""}`}
      </ResumenTabla>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Folio</TableHead>
              <TableHead>Fecha / Hora</TableHead>
              <TableHead className="text-center">Piezas</TableHead>
              {termQuery && <TableHead>Coincide</TableHead>}
              <TableHead>Sucursal</TableHead>
              <TableHead>Operador</TableHead>
              <TableHead>Método</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-center">Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredVentas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colCount} className="py-8 text-center text-muted-foreground">
                  {search.trim()
                    ? `Ninguna venta de este período coincide con «${search.trim()}».${period !== "todo" ? " Prueba con «Todo»." : ""}`
                    : "No hay ventas que coincidan con los filtros"}
                </TableCell>
              </TableRow>
            ) : (
              paginatedVentas.map((venta) => {
                const itemCount = venta.venta?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

                return (
                  <TableRow
                    key={venta.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => setSelectedVenta(venta)}
                  >
                    <TableCell className="font-mono text-sm font-medium">{fmtFolio(venta.id)}</TableCell>
                    <TableCell>
                      <FechaHora iso={venta.fecha} />
                    </TableCell>
                    <TableCell className="text-center tabular-nums">{itemCount}</TableCell>
                    {termQuery && (
                      <TableCell className="max-w-64 text-xs">
                        {matchingLines(venta).flatMap((item, i) =>
                          matchingLots(item, termQuery).map((lot, j) => (
                            <div key={`${i}-${j}`} className="truncate">
                              <span>{item.productName}</span>
                              <span className="text-muted-foreground">
                                {lot.lotNumber ? ` · Lote ${lot.lotNumber}` : ""} · ×{lot.quantity}
                              </span>
                            </div>
                          ))
                        )}
                      </TableCell>
                    )}
                    <TableCell className="text-sm text-muted-foreground">
                      {venta.pharmacies?.[0]?.nombre ?? "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {venta.operador ?? "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <PagoBadges venta={venta} />
                        {venta.esMembresia && (
                          <Badge className="gap-1 bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-emerald-200 font-normal text-xs px-1.5 py-0">
                            <BadgePercent className="h-3 w-3" />
                            {membershipName}
                          </Badge>
                        )}
                        {venta.esProveedor && (
                          <Badge className="gap-1 bg-indigo-100 text-indigo-700 hover:bg-indigo-100 border-indigo-200 font-normal text-xs px-1.5 py-0">
                            <Building2 className="h-3 w-3" />
                            Proveedor
                          </Badge>
                        )}
                        {tarifaDeVenta(venta) && (
                          <Badge className="gap-1 bg-teal-100 text-teal-700 hover:bg-teal-100 border-teal-200 font-normal text-xs px-1.5 py-0">
                            <Tags className="h-3 w-3" />
                            {tarifaDeVenta(venta)?.nombre}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {fmtMoney(venta.total)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant={venta.estado === "completada" ? "default" : "destructive"}>
                        {ESTADO_LABEL[venta.estado]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <TablePagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          label={`${filteredVentas.length} ${filteredVentas.length === 1 ? "venta" : "ventas"}`}
        />
      )}

      <SaleDetailDialog
        venta={selectedVenta}
        open={!!selectedVenta}
        onClose={() => setSelectedVenta(null)}
      />
    </div>
  );
}
