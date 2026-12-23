import raw from "../../config/puntos.json";

export type PuntosConfig = {
  /** Cada cuántos pesos se gana 1 punto. */
  puntosPorCada: number;
  /** Puntos necesarios para un canje. */
  puntosCanje: number;
  /** Descuento en pesos que entrega un canje. */
  descuentoCanje: number;
  /** Canjes permitidos por pedido (la regla actual es 1). */
  maxCanjePorPedido: number;
  /** Meses que duran los puntos desde que se acreditan. */
  vigenciaMeses: number;
  telefonoLongitud: number;
  telefonoPrefijos: string[];
};

/**
 * Fuente única de verdad del programa Puntos Cueva.
 * El build de la tienda copia estos valores a `dist/js/config.js`.
 */
export const PUNTOS_CONFIG: PuntosConfig = Object.freeze({
  puntosPorCada: Number(raw.puntosPorCada),
  puntosCanje: Number(raw.puntosCanje),
  descuentoCanje: Number(raw.descuentoCanje),
  maxCanjePorPedido: Number(raw.maxCanjePorPedido),
  vigenciaMeses: Number(raw.vigenciaMeses),
  telefonoLongitud: Number(raw.telefonoLongitud),
  telefonoPrefijos: raw.telefonoPrefijos.map(String)
});
