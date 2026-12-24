import test from "node:test";
import assert from "node:assert/strict";
import { pedidoPuntosSchema, productSchema, settingsSchema } from "../backend/lib/validation";
import { sanitizeStoreContent } from "../backend/lib/content";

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


test("settingsSchema valida envíos, garantía y testimonios editables", () => {
  const parsed = settingsSchema.parse({
    shipping: {
      zones: [
        { name: "Santo Domingo", cost: null, time: "Ej. 24–48 horas" },
        { name: "Interior del país", cost: 350, time: "Ej. 2–4 días" }
      ]
    },
    warranty: { claimHours: 48 },
    testimonials: [
      { name: "Ana P.", product: "KZ ZS10 Pro X", text: "Llegó rápido y suena excelente." }
    ]
  });

  assert.equal(parsed.shipping?.zones[0].cost, null);
  assert.equal(parsed.warranty?.claimHours, 48);
  assert.equal(parsed.testimonials?.length, 1);

  assert.equal(
    settingsSchema.safeParse({
      shipping: { zones: [] }
    }).success,
    false
  );
  assert.equal(
    settingsSchema.safeParse({
      testimonials: Array.from({ length: 7 }, () => ({
        name: "Ana",
        product: "Producto",
        text: "Comentario"
      }))
    }).success,
    false
  );
});


test("sanitizeStoreContent usa valores por defecto sin inventar testimonios ni precios", () => {
  const defaults = sanitizeStoreContent({});
  assert.equal(defaults.shipping.zones.length, 2);
  assert.equal(defaults.shipping.zones[0].cost, null);
  assert.equal(defaults.shipping.zones[0].name, "Santo Domingo");
  assert.equal(defaults.warranty.claimHours, 48);
  assert.deepEqual(defaults.testimonials, []);

  const custom = sanitizeStoreContent({
    shipping: {
      zones: [
        { name: "Santo Domingo", cost: "250.555", time: "24 h" },
        { name: "", cost: 100, time: "x" }
      ]
    },
    warranty: { claimHours: 900 },
    testimonials: [
      { name: "Ana", product: "KZ", text: "Buen producto" },
      { name: "X", product: "Y", text: "corto" }
    ]
  });
  assert.equal(custom.shipping.zones.length, 1);
  assert.equal(custom.shipping.zones[0].cost, 250.56);
  assert.equal(custom.warranty.claimHours, 48);
  assert.equal(custom.testimonials.length, 1);
});
