-- Cotiza Rápido: esquema inicial
-- Cada usuario tiene un negocio; todo lo demás cuelga del negocio y se protege con RLS.

create table public.negocios (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  ruc text,
  razon_social text not null default '',
  direccion text,
  telefono text,
  email text,
  logo text,                       -- data URL pequeña (PNG, máx ~400px)
  color text not null default '#ff4f00',
  serie_factura text not null default 'F001' check (serie_factura ~ '^F[A-Z0-9]{3}$'),
  serie_boleta  text not null default 'B001' check (serie_boleta  ~ '^B[A-Z0-9]{3}$'),
  sunat_modo text not null default 'simulado' check (sunat_modo in ('simulado','pruebas','produccion')),
  ajustes jsonb not null default '{}'::jsonb,   -- moneda, IGV, validez, forma de pago, pie de página...
  created_at timestamptz not null default now()
);

-- Credenciales del proveedor OSE/PSE. Sin políticas: solo el servidor (service role) puede leerlas.
create table public.negocio_secretos (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  proveedor text not null default 'nubefact',
  ruta text,
  token text,
  updated_at timestamptz not null default now()
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo_doc text not null default '-' check (tipo_doc in ('DNI','RUC','CE','-')),
  num_doc text,
  nombre text not null,
  telefono text,
  email text,
  direccion text,
  created_at timestamptz not null default now()
);

create table public.productos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  precio numeric(12,2) not null default 0 check (precio >= 0),
  unidad text not null default 'NIU' check (unidad in ('NIU','ZZ')),   -- NIU = unidad (bienes), ZZ = servicio
  created_at timestamptz not null default now()
);

create table public.correlativos (
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null check (tipo in ('COT','FAC','BOL')),
  serie text not null,
  ultimo integer not null default 0,
  primary key (negocio_id, tipo, serie)
);

create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null check (tipo in ('COT','FAC','BOL')),
  serie text not null,
  numero integer not null check (numero > 0),
  fecha date not null default current_date,
  vence date,
  cliente_id uuid references public.clientes(id) on delete set null,
  items jsonb not null default '[]'::jsonb,       -- [{d, q, p, u}]
  descuento numeric(5,2) not null default 0 check (descuento between 0 and 100),
  incluye_igv boolean not null default true,
  afecto_igv boolean not null default true,
  igv_tasa numeric(5,2) not null default 18,
  gravada numeric(12,2) not null default 0,
  exonerada numeric(12,2) not null default 0,
  igv numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  notas text,
  estado text not null default 'borrador',        -- cotización: borrador/enviada/aceptada/rechazada; comprobante: borrador/enviada/pagada
  pagado_en date,
  ref_id uuid references public.documentos(id) on delete set null,
  sunat_estado text not null default 'no_enviado'
    check (sunat_estado in ('no_enviado','simulado','pendiente','aceptado','rechazado','error')),
  sunat jsonb,                                    -- respuesta del proveedor: enlaces, hash, QR, mensajes
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (negocio_id, tipo, serie, numero)
);
create index documentos_negocio_fecha on public.documentos (negocio_id, fecha desc);
create index clientes_negocio on public.clientes (negocio_id);
create index productos_negocio on public.productos (negocio_id);

-- ---------- Funciones ----------

create or replace function public.mi_negocio() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.negocios where owner = auth.uid()
$$;

-- Siguiente número de una serie, sin huecos por carreras entre dos pestañas.
create or replace function public.siguiente_numero(p_tipo text, p_serie text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer; neg uuid := public.mi_negocio();
begin
  if neg is null then raise exception 'Primero crea tu negocio'; end if;
  insert into public.correlativos (negocio_id, tipo, serie, ultimo) values (neg, p_tipo, p_serie, 1)
  on conflict (negocio_id, tipo, serie) do update set ultimo = public.correlativos.ultimo + 1
  returning ultimo into n;
  return n;
end $$;

-- Guarda credenciales del proveedor sin que el navegador pueda volver a leerlas.
create or replace function public.guardar_credenciales(p_ruta text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare neg uuid := public.mi_negocio();
begin
  if neg is null then raise exception 'Primero crea tu negocio'; end if;
  if p_ruta !~ '^https://' then raise exception 'La ruta debe empezar con https://'; end if;
  insert into public.negocio_secretos (negocio_id, ruta, token) values (neg, p_ruta, p_token)
  on conflict (negocio_id) do update set ruta = excluded.ruta, token = excluded.token, updated_at = now();
end $$;

create or replace function public.tiene_credenciales() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.negocio_secretos
                 where negocio_id = public.mi_negocio() and coalesce(ruta,'') <> '' and coalesce(token,'') <> '')
$$;

-- Un comprobante ya emitido no se puede cambiar (solo su estado de pago), y el navegador
-- no puede escribir el resultado de SUNAT: eso lo hace solo la función emitir-comprobante.
create or replace function public.proteger_documento() returns trigger
language plpgsql set search_path = '' as $$
declare servidor boolean := current_user in ('service_role','postgres','supabase_admin');
begin
  if tg_op = 'DELETE' then
    if old.sunat_estado in ('simulado','pendiente','aceptado') then
      raise exception 'Un comprobante emitido no se puede eliminar; se anula con una nota de crédito';
    end if;
    return old;
  end if;
  if not servidor then
    if tg_op = 'INSERT' then
      new.sunat_estado := 'no_enviado'; new.sunat := null;
    elsif new.sunat_estado is distinct from old.sunat_estado or new.sunat is distinct from old.sunat then
      raise exception 'El estado SUNAT solo lo cambia el servidor';
    end if;
    if tg_op = 'UPDATE' and old.sunat_estado in ('simulado','pendiente','aceptado') and (
         new.items, new.total, new.cliente_id, new.fecha, new.serie, new.numero, new.tipo, new.descuento, new.igv_tasa, new.incluye_igv, new.afecto_igv)
         is distinct from
        (old.items, old.total, old.cliente_id, old.fecha, old.serie, old.numero, old.tipo, old.descuento, old.igv_tasa, old.incluye_igv, old.afecto_igv) then
      raise exception 'Un comprobante emitido no se puede modificar';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger proteger_documento before insert or update or delete on public.documentos
for each row execute function public.proteger_documento();

-- ---------- Seguridad por fila ----------
alter table public.negocios enable row level security;
alter table public.negocio_secretos enable row level security;
alter table public.clientes enable row level security;
alter table public.productos enable row level security;
alter table public.correlativos enable row level security;
alter table public.documentos enable row level security;

create policy "mi negocio" on public.negocios for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "mis clientes" on public.clientes for all to authenticated
  using (negocio_id = (select public.mi_negocio())) with check (negocio_id = (select public.mi_negocio()));
create policy "mis productos" on public.productos for all to authenticated
  using (negocio_id = (select public.mi_negocio())) with check (negocio_id = (select public.mi_negocio()));
create policy "mis correlativos" on public.correlativos for select to authenticated
  using (negocio_id = (select public.mi_negocio()));
create policy "mis documentos" on public.documentos for all to authenticated
  using (negocio_id = (select public.mi_negocio())) with check (negocio_id = (select public.mi_negocio()));

revoke all on function public.siguiente_numero(text,text), public.guardar_credenciales(text,text), public.tiene_credenciales(), public.mi_negocio() from public, anon;
grant execute on function public.siguiente_numero(text,text), public.guardar_credenciales(text,text), public.tiene_credenciales(), public.mi_negocio() to authenticated;
