/**
 * Inicio del «día» para decidir qué caja abierta es de hoy y cuál se quedó de ayer.
 *
 * Antes se usaba la medianoche del navegador. Juárez (UTC-7) y Delicias (UTC-6) tienen
 * medianoches distintas: una caja de Delicias abierta poco después de su medianoche es «de
 * ayer» vista desde Juárez. Eso dejaba abrir una segunda caja de la misma farmacia, que contaba
 * las ventas de la primera, y la autocierre desde Juárez podía cerrar en ceros la caja buena.
 *
 * Ahora el día empieza en la medianoche más temprana de las zonas de las farmacias, sin
 * importar la zona del navegador: para todas las computadoras, lo abierto después es «de hoy».
 */
export const ZONAS_FARMACIAS = ["America/Chihuahua", "America/Ciudad_Juarez"] as const;

/** Medianoche de hoy en una zona horaria IANA, como instante UTC. */
export function medianocheEn(zona: string, ahora: Date): Date {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(ahora)
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  const utc = Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day));
  // Desfase de la zona en ese día (p. ej. «GMT-06:00»); se calcula dos veces por si cambia de horario.
  const desfase = (instante: number) => {
    const nombre = new Intl.DateTimeFormat("en-US", { timeZone: zona, timeZoneName: "longOffset" })
      .formatToParts(new Date(instante))
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(nombre);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) * 60_000 : 0;
  };
  const primera = utc - desfase(utc);
  return new Date(utc - desfase(primera));
}

export function inicioDiaOperativo(ahora: Date = new Date(), zonas: readonly string[] = ZONAS_FARMACIAS): Date {
  const candidatas = zonas.map((z) => medianocheEn(z, ahora));
  return new Date(Math.min(...candidatas.map((d) => d.getTime())));
}
