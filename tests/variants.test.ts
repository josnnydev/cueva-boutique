import test from "node:test";
import assert from "node:assert/strict";
import { pedidoPuntosSchema, productSchema } from "../backend/lib/validation";

const categoryId = "11111111-1111-4111-8111-111111111111";

const baseProduct = {
  name: "KZ ZSN Pro X",
  price: 1390,
  categoryId
};

test("productSchema aplica valores compatibles por defecto a productos existentes", () => {
  const parsed = productSchema.parse(baseProduct);

  assert.equal(parsed.stockQuantity, 99);
  assert.deepEqual(parsed.colors, []);
  assert.equal(parsed.microphoneOption, false);
});

test("productSchema acepta stock, colores y micrófono y limpia colores duplicados", () => {
  const parsed = productSchema.parse({
    ...baseProduct,
    stockQuantity: 12,
    colors: [" Oro ", "Azul", "oro", "Negro", "AZUL"],
    microphoneOption: true
  });

  assert.equal(parsed.stockQuantity, 12);
  assert.deepEqual(parsed.colors, ["Oro", "Azul", "Negro"]);
  assert.equal(parsed.microphoneOption, true);
});

test("productSchema rechaza stock negativo o demasiados colores", () => {
  assert.equal(
    productSchema.safeParse({ ...baseProduct, stockQuantity: -1 }).success,
    false
  );
  assert.equal(
    productSchema.safeParse({
      ...baseProduct,
      colors: Array.from({ length: 13 }, (_, index) => `Color ${index}`)
    }).success,
    false
  );
});

test("pedidoPuntosSchema admite variantes de color y micrófono sin romper el formato anterior", () => {
  const parsed = pedidoPuntosSchema.parse({
    nombre: "Ana",
    telefono: "8091234567",
    items: [
      { id: "product-kz-zsn-pro-x", quantity: 2, color: "Azul", microphone: true },
      { id: "product-kz-case", quantity: 1 }
    ],
    usarPuntos: false
  });

  assert.equal(parsed.items[0].color, "Azul");
  assert.equal(parsed.items[0].microphone, true);
  assert.equal(parsed.items[1].color, undefined);
  assert.equal(parsed.items[1].microphone, undefined);
});

test("pedidoPuntosSchema valida cantidad y tipo de micrófono", () => {
  assert.equal(
    pedidoPuntosSchema.safeParse({
      nombre: "Ana",
      telefono: "8091234567",
      items: [{ id: "product-kz-case", quantity: 1, microphone: "si" }]
    }).success,
    false
  );
  assert.equal(
    pedidoPuntosSchema.safeParse({
      nombre: "Ana",
      telefono: "8091234567",
      items: [{ id: "product-kz-case", quantity: 0 }]
    }).success,
    false
  );
});
