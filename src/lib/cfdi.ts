/**
 * Lectura de la factura del proveedor (XML CFDI 3.3 / 4.0) para llenar la compra sin teclearla.
 *
 * Solo lee lo que el XML dice: no consulta al SAT si está vigente. El lote y la caducidad no son
 * parte del CFDI, así que se siguen capturando a mano.
 */

export interface ConceptoCfdi {
  /** Clave del proveedor para el artículo; sin ella, la descripción. Con esto se recuerda el producto. */
  clave: string;
  descripcion: string;
  cantidad: number;
  /** Costo por unidad sin IVA y ya con el descuento, en centavos como lo guarda la compra. */
  costoUnitario: number;
  iva: "iva8" | "iva16" | "exento";
  /** Códigos de barras posibles que trae el renglón. */
  codigos: string[];
}

export interface FacturaCfdi {
  uuid: string;
  folio: string;
  total: number;
  emisorRfc: string;
  emisorNombre: string;
  /** Trae un impuesto trasladado distinto del IVA (IEPS): la compra no lo captura. */
  otrosImpuestos: boolean;
  conceptos: ConceptoCfdi[];
}

/** Error que ya viene redactado para mostrarse a la persona. */
export class CfdiError extends Error {
  /** Sí es la factura de la compra, solo que hay que capturarla a mano: el archivo se queda adjunto. */
  constructor(mensaje: string, readonly conservarAdjunto = false) {
    super(mensaje);
  }
}

export function esXml(file: File): boolean {
  return /\.xml$/i.test(file.name) || file.type === "text/xml" || file.type === "application/xml";
}

/** Texto comparable: sin acentos, mayúsculas ni signos. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Un mismo código puede venir como UPC (12) o EAN/GTIN (13 y 14) según los ceros de la izquierda. */
export function variantesDeCodigo(codigo: string): string[] {
  const base = codigo.replace(/^0+/, "");
  if (!base) return [];
  return [...new Set([codigo, base, ...[12, 13, 14].map((n) => base.padStart(n, "0"))])];
}

const hijos = (el: Element, nombre: string) => [...el.children].filter((c) => c.localName === nombre);
const hijo = (el: Element, nombre: string): Element | undefined => hijos(el, nombre)[0];
const num = (el: Element, attr: string) => {
  const n = Number(el.getAttribute(attr) ?? 0);
  return Number.isFinite(n) ? n : 0;
};

function traslados(concepto: Element): Element[] {
  const impuestos = hijo(concepto, "Impuestos");
  const lista = impuestos && hijo(impuestos, "Traslados");
  return lista ? hijos(lista, "Traslado") : [];
}

function ivaDe(concepto: Element, descripcion: string): ConceptoCfdi["iva"] {
  const iva = traslados(concepto).find((t) => t.getAttribute("Impuesto") === "002");
  if (!iva || iva.getAttribute("TipoFactor") === "Exento") return "exento";
  const tasa = num(iva, "TasaOCuota");
  if (tasa === 0) return "exento";
  if (Math.abs(tasa - 0.08) < 0.0001) return "iva8";
  if (Math.abs(tasa - 0.16) < 0.0001) return "iva16";
  throw new CfdiError(`La factura trae una tasa de IVA que el sistema no maneja (${tasa}) en "${descripcion}". Captúrala a mano.`, true);
}

export function leerCfdi(xml: string): FacturaCfdi {
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, "").trim(), "application/xml");
  const raiz = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length > 0 || raiz.localName !== "Comprobante") {
    throw new CfdiError("El archivo no es una factura XML del SAT. Pide al proveedor el XML de la factura.");
  }
  // Una nota de crédito o un pago también son CFDI, pero no son mercancía que entra.
  if (raiz.getAttribute("TipoDeComprobante") !== "I") {
    throw new CfdiError("Este XML no es una factura de compra: puede ser una nota de crédito, un pago o un traslado.");
  }
  const moneda = raiz.getAttribute("Moneda");
  if (moneda && moneda !== "MXN") {
    throw new CfdiError(`La factura está en ${moneda}. Captúrala a mano con los costos en pesos.`, true);
  }
  const complemento = hijos(raiz, "Complemento").flatMap((c) => hijos(c, "TimbreFiscalDigital"))[0];
  const uuid = complemento?.getAttribute("UUID")?.toUpperCase();
  if (!uuid) throw new CfdiError("El XML no está timbrado por el SAT. Pide al proveedor la factura timbrada.");

  const emisor = hijo(raiz, "Emisor");
  const lista = hijo(raiz, "Conceptos");
  const nodos = lista ? hijos(lista, "Concepto") : [];
  if (nodos.length === 0) throw new CfdiError("La factura no trae productos.");

  const conceptos = nodos.map((c): ConceptoCfdi => {
    const descripcion = (c.getAttribute("Descripcion") ?? "").replace(/\s+/g, " ").trim();
    const noId = (c.getAttribute("NoIdentificacion") ?? "").trim();
    const cantidad = num(c, "Cantidad");
    if (cantidad <= 0) throw new CfdiError(`La factura trae una cantidad inválida en "${descripcion}".`);
    const neto = num(c, "Importe") - num(c, "Descuento");
    return {
      clave: noId || normalizar(descripcion),
      descripcion,
      cantidad,
      costoUnitario: Math.max(0, Math.round((neto / cantidad) * 100) / 100),
      iva: ivaDe(c, descripcion),
      codigos: [...new Set(`${noId} ${descripcion}`.match(/(?<!\d)\d{12,14}(?!\d)/g) ?? [])],
    };
  });

  return {
    uuid,
    folio: [raiz.getAttribute("Serie"), raiz.getAttribute("Folio")].filter(Boolean).join("-"),
    total: num(raiz, "Total"),
    emisorRfc: (emisor?.getAttribute("Rfc") ?? "").trim().toUpperCase(),
    emisorNombre: (emisor?.getAttribute("Nombre") ?? "").trim(),
    otrosImpuestos: nodos.some((c) => traslados(c).some((t) => t.getAttribute("Impuesto") !== "002")),
    conceptos,
  };
}
