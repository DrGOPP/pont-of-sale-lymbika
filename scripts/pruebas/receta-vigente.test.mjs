// Datos sintéticos. Verificación de la receta del doctor antes de cobrar.
import { test } from "node:test";
import assert from "node:assert/strict";
const { huellaReceta, compararReceta, confirmarReceta, MENSAJE_RETIRADA } = await import(`${process.env.POS_SRC}/lib/receta-vigente.mjs`);

const receta = (extra = {}) => ({
  documentId: "rx1", folio: "RX-0001", paciente: "Paciente Prueba", doctor: "Dr. Sintético", pedidoEn: null, consulta: null,
  lineas: [{ producto: "p1", nombre: "Paracetamol 500 mg", presentacion: "Caja 10", cantidad: 2, indicaciones: "Cada 8 h" }],
  ...extra,
});
const enCarrito = { id: "rx1", folio: "RX-0001", huella: huellaReceta(receta()) };

test("sigue pendiente e igual: se cobra", () => {
  assert.deepEqual(compararReceta(enCarrito, [receta()]), { estado: "vigente" });
});

test("ya no está en pendientes: retirada", () => {
  assert.deepEqual(compararReceta(enCarrito, [receta({ documentId: "otra" })]), { estado: "retirada" });
  assert.deepEqual(compararReceta(enCarrito, []), { estado: "retirada" });
  assert.equal(MENSAJE_RETIRADA, "El doctor retiró esta receta. No la surtas; confirma con él.");
});

test("cambió cantidad, producto, indicaciones o consulta: pide cargarla de nuevo con la nueva", () => {
  const cambios = [
    receta({ lineas: [{ ...receta().lineas[0], cantidad: 3 }] }),
    receta({ lineas: [{ ...receta().lineas[0], producto: "p2" }] }),
    receta({ lineas: [{ ...receta().lineas[0], indicaciones: "Cada 12 h" }] }),
    receta({ lineas: [...receta().lineas, { producto: "p3", nombre: "Otro", presentacion: null, cantidad: 1, indicaciones: null }] }),
    receta({ consulta: "sr1" }),
  ];
  for (const nueva of cambios) {
    const r = compararReceta(enCarrito, [nueva]);
    assert.equal(r.estado, "cambio");
    assert.equal(r.nueva, nueva);
  }
});

test("pedidoEn, paciente o doctor no cuentan como cambio", () => {
  assert.equal(compararReceta(enCarrito, [receta({ pedidoEn: "2026-12-28T10:00:00Z", doctor: "Otro nombre" })]).estado, "vigente");
});

test("receta cargada antes de este cambio (sin huella): solo se revisa que siga pendiente", () => {
  assert.equal(compararReceta({ id: "rx1", folio: "RX-0001" }, [receta({ lineas: [] })]).estado, "vigente");
  assert.equal(compararReceta({ id: "rx1", folio: "RX-0001" }, []).estado, "retirada");
});

test("sin conexión o error del servidor: no se pudo confirmar (no es retirada)", async () => {
  assert.deepEqual(await confirmarReceta(enCarrito, "f1", async () => { throw new TypeError("Failed to fetch"); }), { estado: "sin-conexion" });
  assert.deepEqual(await confirmarReceta(enCarrito, "f1", async () => { throw new Error("500"); }), { estado: "sin-conexion" });
  assert.deepEqual(await confirmarReceta(enCarrito, null, async () => [receta()]), { estado: "sin-conexion" });
});

test("consulta las pendientes de la farmacia de la caja", async () => {
  let pedida = null;
  const r = await confirmarReceta(enCarrito, "farmacia-sintetica", async (f) => { pedida = f; return [receta()]; });
  assert.equal(pedida, "farmacia-sintetica");
  assert.deepEqual(r, { estado: "vigente" });
});
