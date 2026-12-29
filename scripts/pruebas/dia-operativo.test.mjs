// Inicio del día para cajas: no depende de la zona del navegador.
import { test } from "node:test";
import assert from "node:assert/strict";
const { inicioDiaOperativo, medianocheEn } = await import(`${process.env.POS_SRC}/lib/dia-operativo.mjs`);

const ahora = new Date("2026-12-28T17:07:58Z"); // 11:07 Delicias, 10:07 Juárez
const cajaRC = new Date("2026-12-28T06:08:46Z"); // caja abierta 00:08 en Delicias

test("medianoche de Delicias y de Juárez", () => {
  assert.equal(medianocheEn("America/Chihuahua", ahora).toISOString(), "2026-12-28T06:00:00.000Z");
  assert.equal(medianocheEn("America/Ciudad_Juarez", ahora).toISOString(), "2026-12-28T07:00:00.000Z");
});

test("el día empieza en la medianoche más temprana de las farmacias", () => {
  assert.equal(inicioDiaOperativo(ahora).toISOString(), "2026-12-28T06:00:00.000Z");
});

test("desde Juárez, una caja de Delicias de las 00:08 es de hoy (no se abre otra ni se autocierra)", () => {
  assert.ok(cajaRC >= inicioDiaOperativo(ahora));
});

test("una caja de ayer sigue siendo de ayer", () => {
  assert.ok(new Date("2026-12-28T04:00:00Z") < inicioDiaOperativo(ahora)); // 22:00 del 27 en Delicias
});

test("horario de verano en EE. UU. (Juárez lo sigue)", () => {
  const julio = new Date("2026-07-15T18:00:00Z");
  assert.equal(medianocheEn("America/Ciudad_Juarez", julio).toISOString(), "2026-07-15T06:00:00.000Z");
  assert.equal(medianocheEn("America/Chihuahua", julio).toISOString(), "2026-07-15T06:00:00.000Z");
});
