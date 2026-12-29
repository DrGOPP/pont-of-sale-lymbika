// Datos sintéticos. Lógica pura de la venta bajo costo y de la compra con precio abajo del costo.
import { test } from "node:test";
import assert from "node:assert/strict";
const src = (p) => import(`${process.env.POS_SRC}/${p}.mjs`);
const { lineasParaRevisar, huellaLineas, bajoCosto, paraRevisar, motivoValido } = await src("lib/bajo-costo");
const H = await src("components/admin/purchase/helpers");

const prod = (documentId, extra = {}) => ({ type: "product", quantity: 2, product: { documentId, productName: documentId, price: 80, priceMember: 70 }, ...extra });

test("solo productos, con precio final y lote elegido", () => {
  const items = [prod("p1", { selectedLot: { documentId: "L1" } }), { type: "service", quantity: 1, serviceRate: { documentId: "s1" } }];
  const l = lineasParaRevisar(items, () => 92.8, () => "iva16");
  assert.deepEqual(l, [{ productDocumentId: "p1", quantity: 2, unitPrice: 92.8, tax: "iva16", lotDocumentId: "L1" }]);
});

test("la huella cambia si cambia cantidad, precio o lote", () => {
  const base = lineasParaRevisar([prod("p1")], () => 80, () => "iva0");
  const h = huellaLineas(base);
  assert.equal(h, huellaLineas(lineasParaRevisar([prod("p1")], () => 80, () => "iva0")));
  assert.notEqual(h, huellaLineas(lineasParaRevisar([prod("p1", { quantity: 3 })], () => 80, () => "iva0")));
  assert.notEqual(h, huellaLineas(lineasParaRevisar([prod("p1")], () => 79, () => "iva0")));
  assert.notEqual(h, huellaLineas(lineasParaRevisar([prod("p1", { selectedLot: { documentId: "L2" } })], () => 80, () => "iva0")));
});

test("separa lo que pide autorización de lo que queda para revisar", () => {
  const ls = [{ estado: "bajo-costo" }, { estado: "sin-costo" }, { estado: "costo-dudoso" }, { estado: "ok" }];
  assert.equal(bajoCosto(ls).length, 1);
  assert.equal(paraRevisar(ls).length, 2);
  assert.equal(motivoValido("ok!"), false);
  assert.equal(motivoValido("Precio pactado"), true);
});

const item = (extra = {}) => ({ productId: 1, product: "p1", productName: "Sintético", stockActual: 0, iva: "exento", precioCatalogoActual: 90, precioVenta: 120, lotes: [{ numeroLote: "", cantidad: 1, costoUnitario: 150 }], ...extra });

test("compra: costo arriba de mostrador y miembro pide corregir o motivo", () => {
  // Sin elegir: la sugerida es "esta compra" (sube miembro a 150), mostrador 120 sigue abajo.
  assert.deepEqual(H.preciosBajoCosto(item()), { mostrador: true, miembro: false });
  assert.equal(H.faltaMotivoBajoCosto(item()), true);
  // Mantener miembro en 90: los dos abajo.
  assert.deepEqual(H.preciosBajoCosto(item({ opcionPrecio: "actual" })), { mostrador: true, miembro: true });
});

test("compra: corregir el mostrador o escribir el motivo deja confirmar", () => {
  assert.equal(H.faltaMotivoBajoCosto(item({ precioMostradorNuevo: 180 })), false);
  assert.equal(H.faltaMotivoBajoCosto(item({ motivoBajoCosto: "Promoción del proveedor" })), false);
  assert.equal(H.faltaMotivoBajoCosto(item({ motivoBajoCosto: "ok" })), true);
});

test("compra: el motivo guardado registra la corrección", () => {
  assert.equal(H.motivoParaGuardar(item({ precioMostradorNuevo: 180 })), "Precio corregido en esta compra: mostrador 180.00, miembro 150.00 (sin IVA)");
  assert.equal(H.motivoParaGuardar(item({ motivoBajoCosto: "  Promoción del proveedor " })), "Promoción del proveedor");
  assert.equal(H.motivoParaGuardar(item({ lotes: [{ numeroLote: "", cantidad: 1, costoUnitario: 50 }] })), undefined);
});

test("compra: costo sin capturar no avisa", () => {
  assert.deepEqual(H.preciosBajoCosto(item({ lotes: [{ numeroLote: "", cantidad: 1, costoUnitario: 0 }] })), { mostrador: false, miembro: false });
});
