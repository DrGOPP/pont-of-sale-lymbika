/**
 * Corre `tarea` sobre cada elemento con un tope de peticiones a la vez: de una en una la persona
 * espera de más, y todas juntas le quitarían al servidor las conexiones con las que cobran las cajas.
 */
export async function enParalelo<T>(items: T[], limite: number, tarea: (item: T) => Promise<void>): Promise<void> {
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) await tarea(items[siguiente++]);
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajador));
}
