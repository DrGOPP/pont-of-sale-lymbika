/** Componente `pharmacy.pos-config`: lo que ofrece el POS en esa farmacia. Ver `lib/pos-config.ts`. */
export interface PharmacyPosConfig {
  precioMiembro?: boolean | null;
  precioProveedor?: boolean | null;
  pagoUSD?: boolean | null;
  pagoTarjeta?: boolean | null;
  pagoTransferencia?: boolean | null;
}

/** Componente repetible `pharmacy.tarifa`: tarifa extra del POS. Ver `lib/tarifas.ts`. */
export interface PharmacyTarifa {
  nombre?: string | null;
  precioBase?: "priceMember" | "price" | null;
  activaPorDefecto?: boolean | null;
  recargoTarjeta?: boolean | null;
  mostrarEnTicket?: boolean | null;
  mostrarPorcentaje?: boolean | null;
  reglas?: {
    grupo?: string | null;
    categoria?: { slug?: string | null; categoryName?: string | null } | null;
    /** Strapi manda los decimales como string o number. */
    porcentaje?: number | string | null;
  }[] | null;
}

/** Componente `pharmacy.marca`: apariencia del POS en esa farmacia. Ver `lib/marca.ts`. */
export interface PharmacyMarca {
  colorPrincipal?: string | null;
  logo?: { url: string } | null;
  logoTicket?: { url: string } | null;
}

export interface PharmacyType {
  id: number;
  documentId: string;
  nombre: string;
  clave: string;
  razonSocial?: string | null;
  rfc?: string | null;
  direccion?: string | null;
  contacto_email?: string | null;
  contacto_tel?: string | null;
  min_stock_default: number;
  is_b2b: boolean;
  estado: "activo" | "inactivo";
  /** Solo viene cuando la consulta lo pide con populate. */
  posConfig?: PharmacyPosConfig | null;
  /** Solo viene cuando la consulta lo pide con populate. */
  marca?: PharmacyMarca | null;
  /** Solo viene cuando la consulta lo pide con populate. */
  tarifas?: PharmacyTarifa[] | null;
  /**
   * Consultas (service-rate) que cobra esta farmacia. Vacío = todas. Solo viene cuando la
   * consulta lo pide con populate.
   */
  consultas?: { documentId: string }[] | null;
}
