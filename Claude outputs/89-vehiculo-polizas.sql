-- v3.97.0 Seguros de la flotilla (aplicado por migraciones "vehiculo_polizas" y "vehiculo_polizas_decision")
create table if not exists public.vehiculo_polizas (
  id uuid primary key default gen_random_uuid(), compania text not null, anio integer not null, aseguradora text,
  poliza text not null, vigencia text, serie text, motor text, carga text, descripcion text, version text,
  anio_unidad integer, prima numeric(14,2), vehiculo_id uuid references public.vehiculos(id) on delete set null,
  ligada_por text, es_equipo boolean not null default false, notas text,
  decision text check (decision in ('renovar','no_renovar')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists vehiculo_polizas_unica on public.vehiculo_polizas (compania, anio, poliza);
alter table public.vehiculo_polizas enable row level security;
-- politicas: ver = puede_ver_vehiculo(compania); editar = puede_editar_unidad(compania)
alter table public.vehiculos add column if not exists seguro_no_renovar_anio integer;
