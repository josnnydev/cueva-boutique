-- ============================================================================
-- Cueva Boutique · Stock y variantes de producto
-- ----------------------------------------------------------------------------
-- Migración segura e idempotente. No borra productos, pedidos ni ajustes.
-- Ejecuta este archivo completo en Supabase → SQL Editor → New query → Run.
--
-- Agrega a cada producto:
--   · stock_quantity      cantidad disponible (0 = Agotado)
--   · available_colors    lista JSON de colores (ej. ["Negro", "Azul"])
--   · microphone_option   true = mostrar selector con/sin micrófono
--
-- Los productos existentes conservan is_active y reciben stock 99, sin colores
-- y sin opción de micrófono, así que siguen vendiéndose como antes.
-- El stock se descuenta en la misma transacción al entregar un pedido.
-- ============================================================================

alter table public.products
  add column if not exists stock_quantity integer not null default 99,
  add column if not exists available_colors jsonb not null default '[]'::jsonb,
  add column if not exists microphone_option boolean not null default false;

-- Normaliza valores existentes en caso de que la columna ya existiera.
update public.products
   set stock_quantity = 99
 where stock_quantity is null;

update public.products
   set available_colors = '[]'::jsonb
 where available_colors is null
    or jsonb_typeof(available_colors) <> 'array';

update public.products
   set microphone_option = false
 where microphone_option is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_stock_quantity_check'
       and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_stock_quantity_check
      check (stock_quantity >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'products_available_colors_check'
       and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_available_colors_check
      check (jsonb_typeof(available_colors) = 'array');
  end if;
end;
$$;

comment on column public.products.stock_quantity is
  'Unidades disponibles. 0 se muestra como Agotado y bloquea pedidos.';
comment on column public.products.available_colors is
  'Lista JSON de colores disponibles. Vacía = sin selector de color.';
comment on column public.products.microphone_option is
  'true = el cliente elige con o sin micrófono al pedir.';

-- La vista pública agrega las columnas nuevas al final para no romper la
-- definición anterior. Sigue siendo solo para consultas con service_role.
create or replace view public.catalog_public
with (security_invoker = true) as
select
  p.id,
  p.slug,
  coalesce(p.legacy_anchor, 'product-' || p.slug) as anchor,
  p.name,
  p.short_description,
  p.description,
  p.price,
  p.compare_at_price,
  p.base_discount,
  p.badge,
  p.offer_eligible,
  p.sort_order,
  p.updated_at,
  c.id         as category_id,
  c.slug       as category_slug,
  c.name       as category_name,
  c.sort_order as category_sort_order,
  img.storage_path as image_path,
  img.thumb_path   as thumb_path,
  img.alt          as image_alt,
  img.width        as image_width,
  img.height       as image_height,
  p.stock_quantity,
  p.available_colors,
  p.microphone_option
from public.products p
join public.categories c on c.id = p.category_id
left join lateral (
  select i.storage_path, i.thumb_path, i.alt, i.width, i.height
  from public.product_images i
  where i.product_id = p.id and i.is_primary = true
  order by i.sort_order
  limit 1
) img on true
where p.is_active = true
  and c.is_active = true;

-- ============================================================================
-- Entregar pedido: puntos + descuento de stock en una sola transacción
-- ============================================================================
create or replace function public.entregar_pedido_puntos(
  p_pedido_id uuid,
  p_vigencia_meses integer default 12
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pedido    record;
  v_cliente   record;
  v_reservado integer := 0;
  v_item      record;
  v_stock     integer;
begin
  select * into v_pedido
    from public.pedidos
   where id = p_pedido_id
   for update;

  if not found then
    raise exception 'PEDIDO_NO_ENCONTRADO' using errcode = 'P0001';
  end if;

  if v_pedido.estado = 'cancelado' then
    raise exception 'PEDIDO_CANCELADO' using errcode = 'P0001';
  end if;

  perform public.expirar_puntos_cliente(v_pedido.telefono);

  select saldo_puntos, nombre into v_cliente
    from public.clientes
   where telefono = v_pedido.telefono
   for update;

  if v_pedido.estado = 'entregado' then
    return jsonb_build_object(
      'id', v_pedido.id,
      'estado', v_pedido.estado,
      'yaEntregado', true,
      'saldo', v_cliente.saldo_puntos,
      'disponible', v_cliente.saldo_puntos,
      'puntosGanados', v_pedido.puntos_ganados,
      'puntosCanjeados', v_pedido.puntos_canjeados
    );
  end if;

  -- Descuenta stock por producto (sumando variantes del mismo producto).
  -- Se hace antes de acreditar puntos para que cualquier falta de inventario
  -- cancele toda la operación sin dejar movimientos a medias.
  for v_item in
    select (elem->>'id')::uuid as product_id,
           sum(greatest(1, coalesce((elem->>'quantity')::integer, 1)))::integer as quantity
      from jsonb_array_elements(v_pedido.items) as elem
     where coalesce(elem->>'id', '') ~*
           '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     group by 1
  loop
    select stock_quantity into v_stock
      from public.products
     where id = v_item.product_id
     for update;

    if found then
      if v_stock < v_item.quantity then
        raise exception 'STOCK_INSUFICIENTE' using errcode = 'P0001';
      end if;

      update public.products
         set stock_quantity = stock_quantity - v_item.quantity
       where id = v_item.product_id;
    end if;
  end loop;

  -- El canje se descuenta aquí, no al crear el pedido.
  if v_pedido.puntos_canjeados > 0 then
    if v_cliente.saldo_puntos < v_pedido.puntos_canjeados then
      raise exception 'PUNTOS_INSUFICIENTES' using errcode = 'P0001';
    end if;

    insert into public.puntos_movimientos
      (telefono, tipo, puntos, pedido_id, nota)
    values
      (v_pedido.telefono, 'canjeado', -v_pedido.puntos_canjeados,
       v_pedido.id, 'Canje aplicado al entregar el pedido');

    perform public.consumir_lotes_puntos(
      v_pedido.telefono,
      v_pedido.puntos_canjeados
    );

    update public.clientes
       set saldo_puntos = saldo_puntos - v_pedido.puntos_canjeados,
           updated_at = now()
     where telefono = v_pedido.telefono;

    v_cliente.saldo_puntos := v_cliente.saldo_puntos - v_pedido.puntos_canjeados;
  end if;

  -- Los puntos ganados se acreditan y empiezan su vigencia de 12 meses.
  if v_pedido.puntos_ganados > 0 then
    insert into public.puntos_movimientos
      (telefono, tipo, puntos, pedido_id, nota, expira_at, restante)
    values
      (v_pedido.telefono, 'ganado', v_pedido.puntos_ganados,
       v_pedido.id, 'Puntos ganados por pedido entregado',
       now() + make_interval(months => greatest(1, p_vigencia_meses)),
       v_pedido.puntos_ganados);

    update public.clientes
       set saldo_puntos = saldo_puntos + v_pedido.puntos_ganados,
           updated_at = now()
     where telefono = v_pedido.telefono;

    v_cliente.saldo_puntos := v_cliente.saldo_puntos + v_pedido.puntos_ganados;
  end if;

  update public.pedidos
     set estado = 'entregado',
         updated_at = now()
   where id = v_pedido.id;

  select coalesce(sum(puntos_canjeados), 0)::integer
    into v_reservado
    from public.pedidos
   where telefono = v_pedido.telefono
     and estado = 'nuevo';

  return jsonb_build_object(
    'id', v_pedido.id,
    'estado', 'entregado',
    'yaEntregado', false,
    'saldo', v_cliente.saldo_puntos,
    'disponible', greatest(0, v_cliente.saldo_puntos - v_reservado),
    'puntosGanados', v_pedido.puntos_ganados,
    'puntosCanjeados', v_pedido.puntos_canjeados
  );
end;
$$;

revoke all on function public.entregar_pedido_puntos(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.entregar_pedido_puntos(uuid, integer)
  to service_role;
