import test from "node:test";
import assert from "node:assert/strict";
import {
  calcularCanje,
  calcularPuntosGanados,
  elegirOfertasDelDia,
  normalizarTelefono,
  precioConDescuento,
  type OfferProduct
} from "../netlify/lib/puntos-calc";
import { settingsSchema } from "../netlify/lib/validation";

const producto = (
  id: string,
  overrides: Partial<OfferProduct> = {}
): OfferProduct => ({
  id,
  name: id,
  price: 1000,
  compareAtPrice: null,
  baseDiscount: 0,
  offerEligible: true,
  sortOrder: 0,
  category: { sortOrder: 0 },
  ...overrides
});

test("normalizarTelefono acepta los formatos de RD y rechaza el resto", () => {
  assert.equal(normalizarTelefono("8091234567"), "8091234567");
  assert.equal(normalizarTelefono("809-123-4567"), "8091234567");
  assert.equal(normalizarTelefono("(829) 123 4567"), "8291234567");
  assert.equal(normalizarTelefono("1 849 123 4567"), "8491234567");
  assert.equal(normalizarTelefono("+1 (809) 555-0101"), "8095550101");

  assert.equal(normalizarTelefono(""), null);
  assert.equal(normalizarTelefono("80912345"), null);
  assert.equal(normalizarTelefono("80912345678"), null);
  assert.equal(normalizarTelefono("1234567890"), null);
  assert.equal(normalizarTelefono("abc"), null);
  assert.equal(normalizarTelefono(null), null);
});

test("calcularPuntosGanados usa 1 punto por cada RD$100 y redondea abajo", () => {
  assert.equal(calcularPuntosGanados(0), 0);
  assert.equal(calcularPuntosGanados(99.99), 0);
  assert.equal(calcularPuntosGanados(100), 1);
  assert.equal(calcularPuntosGanados(250), 2);
  assert.equal(calcularPuntosGanados(999.99), 9);
  assert.equal(calcularPuntosGanados(1250), 12);
  assert.equal(calcularPuntosGanados(-50), 0);
});

test("calcularCanje exige 50 puntos y descuenta como máximo RD$250", () => {
  assert.deepEqual(calcularCanje(1000, 49), { puntos: 0, descuento: 0 });
  assert.deepEqual(calcularCanje(0, 500), { puntos: 0, descuento: 0 });
  assert.deepEqual(calcularCanje(1000, 50), { puntos: 50, descuento: 250 });
  assert.deepEqual(calcularCanje(1000, 120), { puntos: 50, descuento: 250 });
  // El total nunca queda por debajo de cero.
  assert.deepEqual(calcularCanje(180, 50), { puntos: 50, descuento: 180 });
});

test("precioConDescuento redondea a centavos y limita el porcentaje", () => {
  assert.equal(precioConDescuento(1000, 15), 850);
  assert.equal(precioConDescuento(1995, 10), 1795.5);
  assert.equal(precioConDescuento(1995, 0), 1995);
  assert.equal(precioConDescuento(1000, 150), 0);
  assert.equal(precioConDescuento(1000, -20), 1000);
});

test("elegirOfertasDelDia es determinista y cambia de un día a otro", () => {
  const products = Array.from({ length: 20 }, (_, index) =>
    producto(`producto-${index}`, {
      name: `Producto ${String(index).padStart(2, "0")}`,
      sortOrder: index
    })
  );
  const settings = {
    enabled: true,
    count: 6,
    step: 0,
    highDiscount: 15,
    highCount: 3,
    lowDiscount: 10,
    startDate: "2026-10-31",
    seed: 484
  };

  const today = new Date("2026-12-01T16:00:00Z");
  const first = elegirOfertasDelDia(products, settings, today);
  const again = elegirOfertasDelDia(products, settings, today);
  const tomorrow = elegirOfertasDelDia(
    products,
    settings,
    new Date("2026-12-02T16:00:00Z")
  );

  assert.equal(first.length, 6);
  assert.deepEqual(first, again);
  assert.notDeepEqual(first, tomorrow);

  // 3 ofertas altas (15%) y 3 bajas (10%).
  assert.equal(first.filter((pick) => pick.discount === 15).length, 3);
  assert.equal(first.filter((pick) => pick.discount === 10).length, 3);
  assert.equal(new Set(first.map((pick) => pick.id)).size, 6);
  for (const pick of first) {
    assert.ok(products.some((product) => product.id === pick.id));
  }
});

test("elegirOfertasDelDia excluye agotados y ofertas permanentes", () => {
  const products = [
    producto("elegible-1"),
    producto("elegible-2"),
    producto("agotado", { offerEligible: false }),
    producto("sin-stock", { soldOut: true }),
    producto("permanente", { compareAtPrice: 1500, baseDiscount: 0 }),
    producto("descuento-propio", { compareAtPrice: 1500, baseDiscount: 20 })
  ];
  const settings = {
    enabled: true,
    count: 6,
    highCount: 3,
    highDiscount: 15,
    lowDiscount: 10,
    startDate: "2026-10-31",
    seed: 77
  };

  const picks = elegirOfertasDelDia(
    products,
    settings,
    new Date("2026-12-01T16:00:00Z")
  );
  const ids = picks.map((pick) => pick.id);

  assert.ok(!ids.includes("agotado"));
  assert.ok(!ids.includes("sin-stock"));
  assert.ok(!ids.includes("permanente"));
  assert.ok(ids.includes("descuento-propio"));
  assert.ok(picks.length <= 3);
});

test("la rotación cambia a medianoche de Santo Domingo (04:00 UTC)", () => {
  const products = Array.from({ length: 20 }, (_, index) =>
    producto(`producto-${index}`, { sortOrder: index })
  );
  const settings = {
    enabled: true,
    count: 6,
    highCount: 3,
    highDiscount: 15,
    lowDiscount: 10,
    startDate: "2026-10-31",
    seed: 484
  };

  const beforeMidnightRd = new Date("2026-12-23T03:59:59Z");
  const afterMidnightRd = new Date("2026-12-23T04:00:00Z");
  const beforeUtcMidnight = new Date("2026-12-23T00:00:00Z");

  assert.deepEqual(
    elegirOfertasDelDia(products, settings, beforeMidnightRd),
    elegirOfertasDelDia(products, settings, beforeUtcMidnight)
  );
  assert.notDeepEqual(
    elegirOfertasDelDia(products, settings, beforeMidnightRd),
    elegirOfertasDelDia(products, settings, afterMidnightRd)
  );
});

test("settingsSchema rechaza ofertas diarias incoherentes", () => {
  const valid = settingsSchema.safeParse({
    dailyOffers: {
      enabled: true,
      count: 6,
      step: 0,
      highDiscount: 15,
      highCount: 3,
      lowDiscount: 10,
      startDate: "2026-10-31",
      seed: 484
    }
  });
  assert.equal(valid.success, true);

  const tooManyHigh = settingsSchema.safeParse({
    dailyOffers: { count: 6, highCount: 10 }
  });
  assert.equal(tooManyHigh.success, false);

  const inverted = settingsSchema.safeParse({
    dailyOffers: { highDiscount: 10, lowDiscount: 15 }
  });
  assert.equal(inverted.success, false);
});

test("elegirOfertasDelDia se apaga con enabled:false", () => {
  const products = [producto("uno")];
  assert.deepEqual(
    elegirOfertasDelDia(
      products,
      { enabled: false, startDate: "2026-10-31", seed: 1 },
      new Date("2026-12-01T16:00:00Z")
    ),
    []
  );
});
