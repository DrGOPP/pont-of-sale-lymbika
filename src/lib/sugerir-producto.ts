import { normalizar } from "@/lib/cfdi";

/**
 * Sugerencia de producto para un renglón de factura que no trae código de barras (hay mayoristas
 * que solo ponen su clave interna). Solo sugiere: siempre lo confirma una persona.
 *
 * Exige que coincidan la marca (primera palabra) y todas las cifras del renglón, porque entre
 * presentaciones suele cambiar solo una: 5 mg o 10 mg, 14 o 28 tabletas.
 */

const cifras = (texto: string) =>
  (texto.replace(/(\d),(?=\d{3}(?!\d))/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

const palabras = (texto: string) => normalizar(texto.replace(/\([^)]*\)/g, " ")).split(" ").filter((p) => /^[a-z]{3,}$/.test(p));

/** Primera palabra del renglón, que es la marca o la sal: con ella se buscan los candidatos. */
export function palabraClave(descripcion: string): string | null {
  return palabras(descripcion)[0] ?? null;
}

/** Con qué buscar los candidatos: la palabra sin acentos y como viene, porque Strapi sí los distingue. */
export function terminosDeBusqueda(descripcion: string): string[] {
  const clave = palabraClave(descripcion);
  if (!clave) return [];
  const original = descripcion.split(/[^\p{L}\d]+/u).find((p) => normalizar(p) === clave);
  return [...new Set([clave, ...(original ? [original.toLowerCase()] : [])])];
}

const incluyeTodas = (tiene: number[], pide: number[]) => {
  const resto = [...tiene];
  return pide.every((n) => {
    const i = resto.indexOf(n);
    if (i === -1) return false;
    resto.splice(i, 1);
    return true;
  });
};

/** El único candidato que coincide; con dos o más parecidos no se sugiere ninguno. */
export function sugerirProducto<T extends { productName: string }>(descripcion: string, candidatos: T[]): T | null {
  const clave = palabraClave(descripcion);
  const pide = cifras(descripcion);
  // Sin cifras no hay con qué distinguir la presentación.
  if (!clave || pide.length === 0) return null;
  const iguales = candidatos.filter((p) => {
    const tiene = cifras(p.productName);
    return palabras(p.productName).includes(clave) && incluyeTodas(tiene, pide) && incluyeTodas(pide, tiene);
  });
  return iguales.length === 1 ? iguales[0] : null;
}
