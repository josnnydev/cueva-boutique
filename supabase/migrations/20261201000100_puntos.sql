-- ============================================================================
-- Cueva Boutique · Puntos Cueva
-- ----------------------------------------------------------------------------
-- Programa de fidelidad por teléfono. Ejecuta este archivo completo en
-- Supabase → SQL Editor → New query → Run.
--
-- Reglas que implementa la base de datos:
--   · 1 punto por cada RD$100 del total final (lo calcula la API).
--   · 50 puntos = RD$250 de descuento, máximo 1 canje por pedido.
--   · El canje se reserva al crear el pedido y se descuenta al entregarlo.
--   · Los puntos se acreditan al entregar y vencen a los 12 meses.
--   · El saldo y sus movimientos se actualizan siempre en la misma transacción.
--   · RLS activado. Solo la API con service_role puede leer o escribir.
-- ============================================================================

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Clientes (identidad = teléfono WhatsApp de 10 dígitos)
-- ============================================================================
create table if not exists public.clientes (
  telefono      text primary key
                check (telefono ~ '^[0-9]{10}$'),
  nombre        text,
  saldo_puntos  integer not null default 0
                check (saldo_puntos >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.clientes is
  'Clientes del programa Puntos Cueva. El teléfono de WhatsApp es la identidad.';

-- ============================================================================
-- 2. Pedidos web
-- ============================================================================
create table if not exists public.pedidos (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  nombre             text not null,
  telefono           text not null references public.clientes(telefono)
                     on update cascade,
  items              jsonb not null default '[]'::jsonb
                     check (jsonb_typeof(items) = 'array'),
  total              numeric(12,2) not null default 0
                     check (total >= 0),
  descuento_aplicado numeric(12,2) not null default 0
                     check (descuento_aplicado >= 0),
  puntos_canjeados   integer not null default 0
                     check (puntos_canjeados >= 0),
  puntos_ganados     integer not null default 0
                     check (puntos_ganados >= 0),
  estado             text not null default 'nuevo'
                     check (estado in ('nuevo', 'entregado', 'cancelado')),
  origen             text not null default 'web'
                     check (origen in ('web'))
);

comment on table public.pedidos is
  'Pedidos creados desde el carrito web. Los puntos se acreditan al entregar.';

-- ============================================================================
-- 3. Movimientos de puntos
-- ----------------------------------------------------------------------------
-- `puntos` lleva el signo: positivo para ganado/ajuste positivo, negativo para
-- canjeado/expirado/ajuste negativo. Los movimientos positivos funcionan como
-- lotes: `restante` indica cuántos de esos puntos siguen disponibles y
-- `expira_at` cuándo vencen. Así el canje consume primero los más antiguos.
-- ============================================================================
create table if not exists public.puntos_movimientos (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  telefono     text not null references public.clientes(telefono)
               on update cascade,
  tipo         text not null
               check (tipo in ('ganado', 'canjeado', 'ajuste', 'expirado')),
  puntos       integer not null check (puntos <> 0),
  pedido_id    uuid references public.pedidos(id) on delete set null,
  nota         text,
  expira_at    timestamptz,
  restante     integer check (restante is null or restante >= 0)
);

comment on table public.puntos_movimientos is
  'Historial y lotes de puntos. El saldo del cliente siempre coincide con sus movimientos.';

-- Refuerza la forma de los lotes sin bloquear los movimientos negativos.
alter table public.puntos_movimientos
  drop constraint if exists puntos_movimientos_lote_check;
alter table public.puntos_movimientos
  add constraint puntos_movimientos_lote_check
  check (
    (puntos > 0 and expira_at is not null and restante is not null)
    or
    (puntos < 0 and expira_at is null and restante is null)
  );

-- ============================================================================
-- 4. Índices
-- ============================================================================
create index if not exists clientes_updated_idx
  on public.clientes(updated_at desc);

create index if not exists clientes_nombre_idx
  on public.clientes (lower(nombre));

create index if not exists pedidos_created_idx
  on public.pedidos(created_at desc);

create index if not exists pedidos_telefono_idx
  on public.pedidos(telefono, created_at desc);

create index if not exists pedidos_estado_idx
  on public.pedidos(estado, created_at desc);

-- Reservas de canje: solo los pedidos nuevos reservan puntos.
create index if not exists pedidos_reserva_idx
  on public.pedidos(telefono)
  where estado = 'nuevo' and puntos_canjeados > 0;

create index if not exists movimientos_telefono_idx
  on public.puntos_movimientos(telefono, created_at desc);

create index if not exists movimientos_pedido_idx
  on public.puntos_movimientos(pedido_id)
  where pedido_id is not null;

create index if not exists movimientos_lotes_idx
  on public.puntos_movimientos(telefono, expira_at)
  where restante > 0;

-- ============================================================================
-- 5. updated_at
-- ============================================================================
drop trigger if exists clientes_touch_updated_at on public.clientes;
create trigger clientes_touch_updated_at
  before update on public.clientes
  for each row execute function public.touch_updated_at();

drop trigger if exists pedidos_touch_updated_at on public.pedidos;
create trigger pedidos_touch_updated_at
  before update on public.pedidos
  for each row execute function public.touch_updated_at();

-- ============================================================================
-- 6. Expiración de puntos (12 meses)
-- ----------------------------------------------------------------------------
-- Convierte en movimiento `expirado` todos los lotes vencidos que todavía
-- tengan puntos sin usar. Se ejecuta antes de cualquier operación de saldo.
-- ============================================================================
create or replace function public.expirar_puntos_cliente(p_telefono text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_saldo    integer;
  v_lote     record;
  v_expirar  integer := 0;
begin
  select saldo_puntos into v_saldo
    from public.clientes
   where telefono = p_telefono
   for update;

  if not found then
    return 0;
  end if;

  for v_lote in
    select id, restante
      from public.puntos_movimientos
     where telefono = p_telefono
       and puntos > 0
       and restante > 0
       and expira_at is not null
       and expira_at <= now()
     order by expira_at, created_at, id
     for update
  loop
    v_expirar := v_expirar + v_lote.restante;
    update public.puntos_movimientos
       set restante = 0
     where id = v_lote.id;
  end loop;

  if v_expirar > 0 then
    update public.clientes
       set saldo_puntos = greatest(0, saldo_puntos - v_expirar)
     where telefono = p_telefono;

    insert into public.puntos_movimientos
      (telefono, tipo, puntos, nota)
    values
      (p_telefono, 'expirado', -v_expirar, 'Puntos vencidos a los 12 meses');
  end if;

  return v_expirar;
end;
$$;

-- ============================================================================
-- 7. Consumo FIFO de lotes
-- ============================================================================
create or replace function public.consumir_lotes_puntos(
  p_telefono text,
  p_puntos integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pendiente integer := p_puntos;
  v_lote      record;
  v_tomar     integer;
begin
  if p_puntos <= 0 then
    return;
  end if;

  for v_lote in
    select id, restante
      from public.puntos_movimientos
     where telefono = p_telefono
       and puntos > 0
       and restante > 0
     order by expira_at nulls last, created_at, id
     for update
  loop
    exit when v_pendiente <= 0;

    v_tomar := least(v_lote.restante, v_pendiente);
    update public.puntos_movimientos
       set restante = restante - v_tomar
     where id = v_lote.id;

    v_pendiente := v_pendiente - v_tomar;
  end loop;

  if v_pendiente > 0 then
    raise exception 'LOTES_INSUFICIENTES'
      using errcode = 'P0001';
  end if;
end;
$$;

-- ============================================================================
-- 8. Consultar saldo público
-- ----------------------------------------------------------------------------
-- Devuelve el saldo disponible (descontando canjes reservados en pedidos
-- nuevos), los puntos pendientes de acreditar y el historial de compras.
-- ============================================================================
create or replace function public.consultar_puntos(p_telefono text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cliente     record;
  v_reservado   integer := 0;
  v_pendientes  integer := 0;
  v_pedidos     integer := 0;
  v_vencimiento timestamptz;
begin
  if p_telefono !~ '^[0-9]{10}$' then
    raise exception 'TELEFONO_INVALIDO' using errcode = 'P0001';
  end if;

  perform public.expirar_puntos_cliente(p_telefono);

  select saldo_puntos, nombre into v_cliente
    from public.clientes
   where telefono = p_telefono;

  if not found then
    return jsonb_build_object(
      'telefono', p_telefono,
      'nombre', null,
      'saldo', 0,
      'disponible', 0,
      'reservado', 0,
      'pendientes', 0,
      'pedidos', 0,
      'proximoVencimiento', null
    );
  end if;

  select coalesce(sum(puntos_canjeados), 0)::integer
    into v_reservado
    from public.pedidos
   where telefono = p_telefono
     and estado = 'nuevo';

  select coalesce(sum(puntos_ganados), 0)::integer
    into v_pendientes
    from public.pedidos
   where telefono = p_telefono
     and estado = 'nuevo';

  select count(*)::integer
    into v_pedidos
    from public.pedidos
   where telefono = p_telefono;

  select min(expira_at)
    into v_vencimiento
    from public.puntos_movimientos
   where telefono = p_telefono
     and restante > 0
     and expira_at is not null;

  return jsonb_build_object(
    'telefono', p_telefono,
    'nombre', v_cliente.nombre,
    'saldo', v_cliente.saldo_puntos,
    'disponible', greatest(0, v_cliente.saldo_puntos - v_reservado),
    'reservado', v_reservado,
    'pendientes', v_pendientes,
    'pedidos', v_pedidos,
    'proximoVencimiento', v_vencimiento
  );
end;
$$;

-- ============================================================================
-- 9. Crear pedido web
-- ----------------------------------------------------------------------------
-- El servidor ya recalculó precios, total, descuento y puntos. La función hace
-- la parte transaccional: crea/actualiza al cliente, valida la reserva de
-- canje (incluidos otros pedidos nuevos) e inserta el pedido.
-- ============================================================================
create or replace function public.crear_pedido_puntos(
  p_nombre text,
  p_telefono text,
  p_items jsonb,
  p_total numeric,
  p_descuento numeric,
  p_puntos_canjeados integer,
  p_puntos_ganados integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cliente    record;
  v_pedido     record;
  v_reservado  integer := 0;
  v_disponible integer := 0;
begin
  if p_telefono !~ '^[0-9]{10}$' then
    raise exception 'TELEFONO_INVALIDO' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'PEDIDO_INVALIDO' using errcode = 'P0001';
  end if;
  if p_total < 0 or p_descuento < 0
     or p_puntos_canjeados < 0 or p_puntos_ganados < 0 then
    raise exception 'PEDIDO_INVALIDO' using errcode = 'P0001';
  end if;

  insert into public.clientes as c (telefono, nombre)
  values (p_telefono, nullif(trim(p_nombre), ''))
  on conflict (telefono) do update
    set nombre = coalesce(nullif(trim(excluded.nombre), ''), c.nombre),
        updated_at = now();

  perform public.expirar_puntos_cliente(p_telefono);

  select saldo_puntos, nombre into v_cliente
    from public.clientes
   where telefono = p_telefono
   for update;

  select coalesce(sum(puntos_canjeados), 0)::integer
    into v_reservado
    from public.pedidos
   where telefono = p_telefono
     and estado = 'nuevo';

  v_disponible := greatest(0, v_cliente.saldo_puntos - v_reservado);

  if p_puntos_canjeados > v_disponible then
    raise exception 'PUNTOS_INSUFICIENTES' using errcode = 'P0001';
  end if;

  insert into public.pedidos
    (nombre, telefono, items, total, descuento_aplicado,
     puntos_canjeados, puntos_ganados, estado, origen)
  values
    (trim(p_nombre), p_telefono, p_items, p_total, p_descuento,
     p_puntos_canjeados, p_puntos_ganados, 'nuevo', 'web')
  returning * into v_pedido;

  return jsonb_build_object(
    'id', v_pedido.id,
    'createdAt', v_pedido.created_at,
    'nombre', v_pedido.nombre,
    'telefono', v_pedido.telefono,
    'items', v_pedido.items,
    'total', v_pedido.total,
    'descuento', v_pedido.descuento_aplicado,
    'puntosCanjeados', v_pedido.puntos_canjeados,
    'puntosGanados', v_pedido.puntos_ganados,
    'estado', v_pedido.estado,
    'saldo', v_cliente.saldo_puntos,
    'disponible', v_disponible - p_puntos_canjeados,
    'reservado', v_reservado + p_puntos_canjeados
  );
end;
$$;

-- ============================================================================
-- 10. Entregar pedido: acredita puntos y descuenta el canje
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
  v_pedido   record;
  v_cliente  record;
  v_reservado integer := 0;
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

-- ============================================================================
-- 11. Cancelar pedido: libera la reserva, no acredita nada
-- ============================================================================
create or replace function public.cancelar_pedido_puntos(p_pedido_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pedido record;
begin
  select * into v_pedido
    from public.pedidos
   where id = p_pedido_id
   for update;

  if not found then
    raise exception 'PEDIDO_NO_ENCONTRADO' using errcode = 'P0001';
  end if;

  if v_pedido.estado = 'entregado' then
    raise exception 'PEDIDO_ENTREGADO' using errcode = 'P0001';
  end if;

  if v_pedido.estado <> 'cancelado' then
    update public.pedidos
       set estado = 'cancelado',
           updated_at = now()
     where id = v_pedido.id;
  end if;

  return jsonb_build_object(
    'id', v_pedido.id,
    'estado', 'cancelado',
    'puntosCanjeados', v_pedido.puntos_canjeados,
    'puntosGanados', 0
  );
end;
$$;

-- ============================================================================
-- 12. Ajuste manual del administrador
-- ----------------------------------------------------------------------------
-- La nota es obligatoria. Un ajuste negativo no puede dejar el saldo por
-- debajo de los canjes ya reservados en pedidos nuevos.
-- ============================================================================
create or replace function public.ajustar_puntos_cliente(
  p_telefono text,
  p_nombre text,
  p_puntos integer,
  p_nota text,
  p_vigencia_meses integer default 12
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cliente   record;
  v_reservado integer := 0;
  v_disponible integer := 0;
  v_movimiento record;
begin
  if p_telefono !~ '^[0-9]{10}$' then
    raise exception 'TELEFONO_INVALIDO' using errcode = 'P0001';
  end if;
  if p_puntos = 0 then
    raise exception 'AJUSTE_INVALIDO' using errcode = 'P0001';
  end if;
  if p_nota is null or length(trim(p_nota)) < 3 then
    raise exception 'NOTA_REQUERIDA' using errcode = 'P0001';
  end if;

  insert into public.clientes as c (telefono, nombre)
  values (p_telefono, nullif(trim(p_nombre), ''))
  on conflict (telefono) do update
    set nombre = coalesce(nullif(trim(excluded.nombre), ''), c.nombre),
        updated_at = now();

  perform public.expirar_puntos_cliente(p_telefono);

  select saldo_puntos, nombre into v_cliente
    from public.clientes
   where telefono = p_telefono
   for update;

  select coalesce(sum(puntos_canjeados), 0)::integer
    into v_reservado
    from public.pedidos
   where telefono = p_telefono
     and estado = 'nuevo';

  v_disponible := greatest(0, v_cliente.saldo_puntos - v_reservado);

  if p_puntos < 0 and abs(p_puntos) > v_disponible then
    raise exception 'PUNTOS_INSUFICIENTES' using errcode = 'P0001';
  end if;

  if p_puntos > 0 then
    insert into public.puntos_movimientos
      (telefono, tipo, puntos, nota, expira_at, restante)
    values
      (p_telefono, 'ajuste', p_puntos, trim(p_nota),
       now() + make_interval(months => greatest(1, p_vigencia_meses)),
       p_puntos)
    returning * into v_movimiento;
  else
    insert into public.puntos_movimientos
      (telefono, tipo, puntos, nota)
    values
      (p_telefono, 'ajuste', p_puntos, trim(p_nota))
    returning * into v_movimiento;

    perform public.consumir_lotes_puntos(p_telefono, abs(p_puntos));
  end if;

  update public.clientes
     set saldo_puntos = saldo_puntos + p_puntos,
         updated_at = now()
   where telefono = p_telefono;

  return jsonb_build_object(
    'telefono', p_telefono,
    'saldo', v_cliente.saldo_puntos + p_puntos,
    'disponible', greatest(0, v_disponible + p_puntos),
    'movimiento', to_jsonb(v_movimiento)
  );
end;
$$;

-- ============================================================================
-- 13. Seguridad: RLS y permisos
-- ----------------------------------------------------------------------------
-- La tienda nunca habla directo con Supabase: todo pasa por las Functions con
-- service_role. No hay políticas para anon/authenticated.
-- ============================================================================
alter table public.clientes enable row level security;
alter table public.pedidos enable row level security;
alter table public.puntos_movimientos enable row level security;

revoke all on table public.clientes from anon, authenticated;
revoke all on table public.pedidos from anon, authenticated;
revoke all on table public.puntos_movimientos from anon, authenticated;

grant select, insert, update, delete on table public.clientes to service_role;
grant select, insert, update, delete on table public.pedidos to service_role;
grant select, insert, update, delete on table public.puntos_movimientos to service_role;

revoke all on function public.expirar_puntos_cliente(text)
  from public, anon, authenticated;
revoke all on function public.consumir_lotes_puntos(text, integer)
  from public, anon, authenticated;
revoke all on function public.consultar_puntos(text)
  from public, anon, authenticated;
revoke all on function public.crear_pedido_puntos(text, text, jsonb, numeric, numeric, integer, integer)
  from public, anon, authenticated;
revoke all on function public.entregar_pedido_puntos(uuid, integer)
  from public, anon, authenticated;
revoke all on function public.cancelar_pedido_puntos(uuid)
  from public, anon, authenticated;
revoke all on function public.ajustar_puntos_cliente(text, text, integer, text, integer)
  from public, anon, authenticated;

grant execute on function public.consultar_puntos(text) to service_role;
grant execute on function public.crear_pedido_puntos(text, text, jsonb, numeric, numeric, integer, integer)
  to service_role;
grant execute on function public.entregar_pedido_puntos(uuid, integer) to service_role;
grant execute on function public.cancelar_pedido_puntos(uuid) to service_role;
grant execute on function public.ajustar_puntos_cliente(text, text, integer, text, integer)
  to service_role;
