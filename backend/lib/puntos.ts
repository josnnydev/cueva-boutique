import { audit, type AdminUser } from "./auth";
import { buildCatalog } from "./catalog";
import { AppError } from "./errors";
import { PUNTOS_CONFIG } from "./puntos-config";
import {
  calcularCanje,
  calcularPuntosGanados,
  elegirOfertasDelDia,
  normalizarTelefono,
  precioConDescuento,
  roundMoney
} from "./puntos-calc";
import { getSupabase } from "./supabase";

export type PedidoPuntosInput = {
  nombre: string;
  telefono: string;
  items: Array<{
    id: string;
    quantity: number;
    color?: string | null;
    microphone?: boolean | null;
  }>;
  usarPuntos: boolean;
};

export type PuntosResumen = {
  telefono: string;
  nombre: string | null;
  saldo: number;
  disponible: number;
  reservado: number;
  pendientes: number;
  pedidos: number;
  proximoVencimiento: string | null;
  faltaParaCanje: number;
  puedeCanjear: boolean;
};

type RpcCliente = {
  telefono?: string;
  nombre?: string | null;
  saldo?: number;
  disponible?: number;
  reservado?: number;
  pendientes?: number;
  pedidos?: number;
  proximoVencimiento?: string | null;
};

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function mapPuntosError(error: unknown): never {
  const message = String((error as { message?: string } | null)?.message || "");

  if (message.includes("PUNTOS_INSUFICIENTES")) {
    throw new AppError(
      409,
      "PUNTOS_INSUFICIENTES",
      "No hay puntos suficientes para este canje. Actualiza tu saldo e inténtalo de nuevo."
    );
  }
  if (message.includes("PEDIDO_NO_ENCONTRADO")) {
    throw new AppError(404, "PEDIDO_NO_ENCONTRADO", "El pedido ya no existe.");
  }
  if (message.includes("PEDIDO_CANCELADO")) {
    throw new AppError(
      409,
      "PEDIDO_CANCELADO",
      "Este pedido está cancelado y no se puede entregar."
    );
  }
  if (message.includes("PEDIDO_ENTREGADO")) {
    throw new AppError(
      409,
      "PEDIDO_ENTREGADO",
      "Un pedido entregado no se puede cancelar."
    );
  }
  if (message.includes("NOTA_REQUERIDA")) {
    throw new AppError(422, "NOTA_REQUERIDA", "Escribe una nota para el ajuste.");
  }
  if (message.includes("TELEFONO_INVALIDO")) {
    throw new AppError(
      422,
      "TELEFONO_INVALIDO",
      "Escribe un teléfono de WhatsApp de 10 dígitos (809, 829 o 849)."
    );
  }
  if (message.includes("AJUSTE_INVALIDO") || message.includes("PEDIDO_INVALIDO")) {
    throw new AppError(422, "DATOS_INVALIDOS", "Revisa los datos e inténtalo de nuevo.");
  }
  if (message.includes("STOCK_INSUFICIENTE")) {
    throw new AppError(
      409,
      "STOCK_INSUFICIENTE",
      "No hay stock suficiente para entregar este pedido. Repón el inventario o cancélalo."
    );
  }

  throw error;
}

function mapResumen(data: RpcCliente | null, fallbackTelefono: string): PuntosResumen {
  const disponible = Math.max(0, toNumber(data?.disponible));
  return {
    telefono: String(data?.telefono || fallbackTelefono),
    nombre: data?.nombre ? String(data.nombre) : null,
    saldo: Math.max(0, toNumber(data?.saldo)),
    disponible,
    reservado: Math.max(0, toNumber(data?.reservado)),
    pendientes: Math.max(0, toNumber(data?.pendientes)),
    pedidos: Math.max(0, toNumber(data?.pedidos)),
    proximoVencimiento: data?.proximoVencimiento
      ? String(data.proximoVencimiento)
      : null,
    faltaParaCanje: Math.max(0, PUNTOS_CONFIG.puntosCanje - disponible),
    puedeCanjear: disponible >= PUNTOS_CONFIG.puntosCanje
  };
}

export async function consultarPuntos(telefono: string): Promise<PuntosResumen> {
  const normalized = normalizarTelefono(telefono);
  if (!normalized) {
    throw new AppError(
      422,
      "TELEFONO_INVALIDO",
      "Escribe un teléfono de WhatsApp de 10 dígitos (809, 829 o 849)."
    );
  }

  const { data, error } = await getSupabase().rpc("consultar_puntos", {
    p_telefono: normalized
  });

  if (error) mapPuntosError(error);
  return mapResumen((data || null) as RpcCliente | null, normalized);
}

export async function crearPedidoPuntos(input: PedidoPuntosInput) {
  const telefono = normalizarTelefono(input.telefono);
  if (!telefono) {
    throw new AppError(
      422,
      "TELEFONO_INVALIDO",
      "Escribe un teléfono de WhatsApp de 10 dígitos (809, 829 o 849)."
    );
  }

  const catalog = await buildCatalog();
  const ofertas = elegirOfertasDelDia(
    catalog.products.map((product) => ({
      id: product.id,
      name: product.name,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      baseDiscount: product.baseDiscount,
      offerEligible: product.offerEligible,
      soldOut: product.soldOut,
      sortOrder: product.sortOrder,
      category: { sortOrder: product.category.sortOrder }
    })),
    catalog.dailyOffers
  );
  const descuentosDelDia = new Map(
    ofertas.map((pick) => [pick.id, pick.discount])
  );
  // El navegador identifica la tarjeta con `product-<slug>` (ancla histórica);
  // también aceptamos el UUID y el slug para no depender del formato del carrito.
  const productos = new Map<
    string,
    (typeof catalog.products)[number]
  >();
  for (const product of catalog.products) {
    productos.set(product.id, product);
    productos.set(product.slug, product);
    productos.set(product.anchor, product);
  }

  const buscarProducto = (reference: string) => {
    const value = reference.trim();
    return (
      productos.get(value) ||
      productos.get(`product-${value}`) ||
      null
    );
  };

  // Resuelve referencias, une cantidades repetidas de la misma variante y
  // valida color, micrófono y stock contra el catálogo actual antes de confiar
  // en cualquier precio.
  const cantidades = new Map<
    string,
    {
      product: (typeof catalog.products)[number];
      quantity: number;
      color: string | null;
      microphone: boolean | null;
    }
  >();
  const totalPorProducto = new Map<string, number>();

  for (const item of input.items) {
    const product = buscarProducto(item.id);
    if (!product) {
      throw new AppError(
        422,
        "PRODUCTO_NO_DISPONIBLE",
        "Uno de los productos ya no está disponible. Actualiza el carrito."
      );
    }

    if (product.soldOut) {
      throw new AppError(
        422,
        "PRODUCTO_AGOTADO",
        `${product.name} está agotado. Quítalo del carrito para continuar.`
      );
    }

    let color: string | null = null;
    if (product.colors.length > 0) {
      const requested = String(item.color ?? "").trim();
      if (!requested || !product.colors.includes(requested)) {
        throw new AppError(
          422,
          "VARIANTE_INVALIDA",
          `Selecciona un color disponible para ${product.name}.`
        );
      }
      color = requested;
    } else if (String(item.color ?? "").trim()) {
      throw new AppError(
        422,
        "VARIANTE_INVALIDA",
        `${product.name} ya no tiene el color seleccionado. Actualiza el carrito.`
      );
    }

    let microphone: boolean | null = null;
    if (product.microphoneOption) {
      if (typeof item.microphone !== "boolean") {
        throw new AppError(
          422,
          "VARIANTE_INVALIDA",
          `Selecciona si quieres micrófono para ${product.name}.`
        );
      }
      microphone = item.microphone;
    }

    const variantKey = `${product.id}|${color ?? ""}|${
      microphone === null ? "" : microphone ? "1" : "0"
    }`;
    const mergeKey = variantKey;
    const previous = cantidades.get(mergeKey);
    const nextQuantity = (previous?.quantity || 0) + item.quantity;
    if (nextQuantity > 99) {
      throw new AppError(
        422,
        "CANTIDAD_INVALIDA",
        `Solo puedes pedir hasta 99 unidades de ${product.name} por variante.`
      );
    }
    const totalProducto = (totalPorProducto.get(product.id) || 0) + item.quantity;
    if (totalProducto > product.stockQuantity) {
      throw new AppError(
        422,
        "STOCK_INSUFICIENTE",
        `${product.name} solo tiene ${product.stockQuantity} ${
          product.stockQuantity === 1 ? "unidad disponible" : "unidades disponibles"
        }. Ajusta la cantidad en el carrito.`
      );
    }

    totalPorProducto.set(product.id, totalProducto);
    cantidades.set(mergeKey, {
      product,
      quantity: nextQuantity,
      color,
      microphone
    });
  }

  if (!cantidades.size) {
    throw new AppError(422, "CARRITO_VACIO", "Tu carrito está vacío.");
  }

  const items: Array<{
    id: string;
    name: string;
    quantity: number;
    color: string | null;
    microphone: boolean | null;
    basePrice: number;
    unitPrice: number;
    discount: number;
    lineTotal: number;
  }> = [];

  let subtotal = 0;
  let ahorro = 0;

  for (const { product, quantity, color, microphone } of cantidades.values()) {
    const descuento = Math.max(
      toNumber(product.baseDiscount),
      descuentosDelDia.get(product.id) || 0
    );
    const basePrice = toNumber(product.price);
    const unitPrice = precioConDescuento(basePrice, descuento);
    const lineTotal = roundMoney(unitPrice * quantity);

    subtotal = roundMoney(subtotal + lineTotal);
    ahorro = roundMoney(ahorro + (basePrice - unitPrice) * quantity);

    items.push({
      id: product.id,
      name: product.name,
      quantity,
      color,
      microphone,
      basePrice,
      unitPrice,
      discount: descuento,
      lineTotal
    });
  }

  const actual = await consultarPuntos(telefono);
  const canje = input.usarPuntos
    ? calcularCanje(subtotal, actual.disponible)
    : { puntos: 0, descuento: 0 };

  if (input.usarPuntos && canje.puntos === 0) {
    throw new AppError(
      409,
      "PUNTOS_INSUFICIENTES",
      `Te faltan ${actual.faltaParaCanje} puntos para cambiar por RD$${PUNTOS_CONFIG.descuentoCanje}.`
    );
  }

  const total = roundMoney(Math.max(0, subtotal - canje.descuento));
  const puntosGanados = calcularPuntosGanados(total);

  const { data, error } = await getSupabase().rpc("crear_pedido_puntos", {
    p_nombre: input.nombre,
    p_telefono: telefono,
    p_items: items,
    p_total: total,
    p_descuento: canje.descuento,
    p_puntos_canjeados: canje.puntos,
    p_puntos_ganados: puntosGanados
  });

  if (error) mapPuntosError(error);

  const pedido = (data || {}) as Record<string, unknown>;
  const puntos = await consultarPuntos(telefono);

  return {
    pedido: {
      id: String(pedido.id || ""),
      createdAt: pedido.createdAt || null,
      nombre: String(pedido.nombre || input.nombre),
      telefono,
      items,
      subtotal,
      ahorro,
      total,
      descuento: canje.descuento,
      puntosCanjeados: canje.puntos,
      puntosGanados,
      estado: String(pedido.estado || "nuevo")
    },
    puntos
  };
}

export async function listarPedidos(options: {
  estado?: string;
  q?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Math.floor(options.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(options.limit || 30)));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = getSupabase()
    .from("pedidos")
    .select(
      "id,created_at,nombre,telefono,items,total,descuento_aplicado,puntos_canjeados,puntos_ganados,estado,origen",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  const estado = String(options.estado || "").trim();
  if (estado && ["nuevo", "entregado", "cancelado"].includes(estado)) {
    query = query.eq("estado", estado);
  }

  const q = String(options.q || "")
    .trim()
    .replace(/[%,()]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 60);
  if (q) {
    query = query.or(`nombre.ilike.%${q}%,telefono.ilike.%${q}%`);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    items: (data || []).map((row: any) => ({
      id: row.id,
      createdAt: row.created_at,
      nombre: row.nombre,
      telefono: row.telefono,
      items: row.items,
      total: toNumber(row.total),
      descuento: toNumber(row.descuento_aplicado),
      puntosCanjeados: toNumber(row.puntos_canjeados),
      puntosGanados: toNumber(row.puntos_ganados),
      estado: row.estado,
      origen: row.origen
    })),
    total: count || 0,
    page,
    limit
  };
}

export async function cambiarEstadoPedido(
  id: string,
  estado: "entregado" | "cancelado",
  actor: AdminUser
) {
  const rpc =
    estado === "entregado" ? "entregar_pedido_puntos" : "cancelar_pedido_puntos";
  const args =
    estado === "entregado"
      ? { p_pedido_id: id, p_vigencia_meses: PUNTOS_CONFIG.vigenciaMeses }
      : { p_pedido_id: id };

  const { data, error } = await getSupabase().rpc(rpc, args);
  if (error) mapPuntosError(error);

  await audit({
    actor,
    action: estado === "entregado" ? "order.deliver" : "order.cancel",
    entity: "pedido",
    entityId: id,
    diff: { estado }
  });

  return data || { id, estado };
}

export async function obtenerPuntosAdmin(options: {
  telefono?: string;
  q?: string;
}) {
  const telefono = String(options.telefono || "").trim();

  if (telefono) {
    const normalizado = normalizarTelefono(telefono);
    if (!normalizado) {
      throw new AppError(
        422,
        "TELEFONO_INVALIDO",
        "Escribe un teléfono de WhatsApp de 10 dígitos (809, 829 o 849)."
      );
    }

    const cliente = await consultarPuntos(normalizado);
    const supabase = getSupabase();

    const [movimientosResult, pedidosResult] = await Promise.all([
      supabase
        .from("puntos_movimientos")
        .select("id,created_at,tipo,puntos,pedido_id,nota,expira_at,restante")
        .eq("telefono", normalizado)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("pedidos")
        .select(
          "id,created_at,total,descuento_aplicado,puntos_canjeados,puntos_ganados,estado"
        )
        .eq("telefono", normalizado)
        .order("created_at", { ascending: false })
        .limit(30)
    ]);

    if (movimientosResult.error) throw movimientosResult.error;
    if (pedidosResult.error) throw pedidosResult.error;

    return {
      cliente,
      movimientos: (movimientosResult.data || []).map((row: any) => ({
        id: row.id,
        createdAt: row.created_at,
        tipo: row.tipo,
        puntos: toNumber(row.puntos),
        pedidoId: row.pedido_id,
        nota: row.nota,
        expiraAt: row.expira_at,
        restante: row.restante === null ? null : toNumber(row.restante)
      })),
      pedidos: (pedidosResult.data || []).map((row: any) => ({
        id: row.id,
        createdAt: row.created_at,
        total: toNumber(row.total),
        descuento: toNumber(row.descuento_aplicado),
        puntosCanjeados: toNumber(row.puntos_canjeados),
        puntosGanados: toNumber(row.puntos_ganados),
        estado: row.estado
      }))
    };
  }

  const q = String(options.q || "")
    .trim()
    .replace(/[%,()]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 60);

  let query = getSupabase()
    .from("clientes")
    .select("telefono,nombre,saldo_puntos,created_at,updated_at")
    .order("updated_at", { ascending: false })
    .limit(30);

  if (q) {
    query = query.or(`nombre.ilike.%${q}%,telefono.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  return {
    clientes: (data || []).map((row: any) => ({
      telefono: row.telefono,
      nombre: row.nombre,
      saldo: toNumber(row.saldo_puntos),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }))
  };
}

export async function ajustarPuntos(
  input: {
    telefono: string;
    nombre?: string;
    puntos: number;
    nota: string;
  },
  actor: AdminUser
) {
  const telefono = normalizarTelefono(input.telefono);
  if (!telefono) {
    throw new AppError(
      422,
      "TELEFONO_INVALIDO",
      "Escribe un teléfono de WhatsApp de 10 dígitos (809, 829 o 849)."
    );
  }

  const { data, error } = await getSupabase().rpc("ajustar_puntos_cliente", {
    p_telefono: telefono,
    p_nombre: input.nombre || "",
    p_puntos: input.puntos,
    p_nota: input.nota,
    p_vigencia_meses: PUNTOS_CONFIG.vigenciaMeses
  });

  if (error) mapPuntosError(error);

  await audit({
    actor,
    action: "points.adjust",
    entity: "cliente",
    entityId: telefono,
    diff: { puntos: input.puntos, nota: input.nota }
  });

  return data || {};
}
