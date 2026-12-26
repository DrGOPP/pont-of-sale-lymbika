"use client";

import { useState } from "react";
import { useGetCompras } from "@/api/getCompras";
import { HistorialEstado } from "@/components/admin/historial-estado";
import { useAlcanceSucursal } from "@/hooks/useAlcanceSucursal";
import { ComprasTable } from "@/components/admin/compras-table";
import { NewPurchaseDialog } from "@/components/admin/new-purchase-dialog";

export default function ComprasPage() {
  const alcance = useAlcanceSucursal();
  const { result: compras, loading, error, refetch } = useGetCompras({
    pharmacyDocId: alcance.pharmacyDocId,
    enabled: alcance.listo && !alcance.sinSucursal,
  });
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="space-y-4 flex-1 min-h-0 overflow-y-auto">
      <h1 className="text-2xl font-bold">Compras</h1>

      <HistorialEstado loading={loading} error={error} sinSucursal={alcance.sinSucursal}>
        <ComprasTable
          compras={compras}
          sucursalFija={alcance.sucursal}
          onNuevaCompra={() => setDialogOpen(true)}
        />
      </HistorialEstado>

      {/* El diálogo busca sus productos en el backend y ya patcheó el stock al
          confirmar: aquí solo queda recargar el historial. */}
      <NewPurchaseDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCompraComplete={refetch}
      />
    </div>
  );
}
