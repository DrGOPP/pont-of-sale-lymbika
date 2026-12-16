"use client";

import { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { CajaType } from "@/types/caja";
import { useGetCajaAbierta } from "@/api/getCajaAbierta";
import { useEfectivoCaja, EfectivoCaja } from "@/api/useEfectivoCaja";
import { CierreResumenData } from "@/types/cierre";
import { autoCloseCajas } from "@/api/autoCloseCajas";
import { DEFAULT_POS_CONFIG, resolvePosConfig, type PosConfig } from "@/lib/pos-config";
import { DEFAULT_MARCA, resolveMarca, type Marca } from "@/lib/marca";

interface CajaContextType {
  caja: CajaType | null;
  loading: boolean;
  refetch: () => void;
  efectivo: EfectivoCaja | null;
  refetchEfectivo: () => void;
  pharmacyId: string | null | undefined;
  setPharmacyId: (id: string) => void;
  cierreResumen: CierreResumenData | null;
  setCierreResumen: (data: CierreResumenData | null) => void;
  /** Tarifas y formas de pago de la farmacia de la caja abierta (defaults sin caja). */
  posConfig: PosConfig;
  /** Color y logos de la farmacia de la caja abierta (la de Lymbika sin caja). */
  marca: Marca;
  /**
   * Consultas que cobra la farmacia de la caja abierta (documentId de service-rate). `null` =
   * todas: la farmacia no tiene ninguna asignada (Lymbika) o no hay caja.
   */
  consultasFarmacia: Set<string> | null;
  /**
   * El operador pidió elegir otra sucursal con una caja ya abierta (botón del navbar).
   * Sin esto el POS siempre entra a la farmacia guardada en la computadora.
   */
  cambiandoFarmacia: boolean;
  setCambiandoFarmacia: (v: boolean) => void;
}

const CajaContext = createContext<CajaContextType>({
  caja: null,
  loading: true,
  refetch: () => {},
  efectivo: null,
  refetchEfectivo: () => {},
  pharmacyId: undefined,
  setPharmacyId: () => {},
  cierreResumen: null,
  setCierreResumen: () => {},
  posConfig: DEFAULT_POS_CONFIG,
  marca: DEFAULT_MARCA,
  consultasFarmacia: null,
  cambiandoFarmacia: false,
  setCambiandoFarmacia: () => {},
});

export function CajaProvider({ children }: { children: React.ReactNode }) {
  const [pharmacyId, setPharmacyIdState] = useState<string | null | undefined>(undefined);
  const [cierreResumen, setCierreResumen] = useState<CierreResumenData | null>(null);
  const [cambiandoFarmacia, setCambiandoFarmacia] = useState(false);

  useEffect(() => {
    setPharmacyIdState(localStorage.getItem("pos_pharmacy_id"));
  }, []);

  const setPharmacyId = useCallback((id: string) => {
    localStorage.setItem("pos_pharmacy_id", id);
    setPharmacyIdState(id);
  }, []);

  useEffect(() => {
    if (!pharmacyId) return;
    autoCloseCajas(pharmacyId).catch(() => {});
  }, [pharmacyId]);

  const { result, loading, refetch } = useGetCajaAbierta(pharmacyId);
  const { result: efectivo, refetch: refetchEfectivo } = useEfectivoCaja(
    result?.fondoInicial ?? null,
    result?.pharmacy?.documentId ?? null,
    result?.fecha ?? null,
  );

  const posConfig = useMemo(
    () => resolvePosConfig(result?.pharmacy?.posConfig, result?.pharmacy?.tarifas),
    [result?.pharmacy?.posConfig, result?.pharmacy?.tarifas]
  );
  const marca = useMemo(() => resolveMarca(result?.pharmacy?.marca), [result?.pharmacy?.marca]);
  // Si la farmacia tiene consultas asignadas solo se cobran esas; sin ninguna, todas. Así la
  // farmacia principal no tiene que relacionarse con cada consulta.
  const consultasFarmacia = useMemo(() => {
    const ids = (result?.pharmacy?.consultas ?? []).map((c) => c.documentId).filter(Boolean);
    return ids.length > 0 ? new Set(ids) : null;
  }, [result?.pharmacy?.consultas]);

  return (
    <CajaContext.Provider value={{ caja: result, loading, refetch, efectivo, refetchEfectivo, pharmacyId, setPharmacyId, cierreResumen, setCierreResumen, posConfig, marca, consultasFarmacia, cambiandoFarmacia, setCambiandoFarmacia }}>
      {children}
    </CajaContext.Provider>
  );
}

export function useCaja() {
  return useContext(CajaContext);
}
