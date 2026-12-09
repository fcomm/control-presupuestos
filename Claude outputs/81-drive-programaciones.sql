-- v3.53.0: carpetas de Programaciones de Pago en Google Drive (piloto OSB). Aplicado en Supabase.
alter table public.solicitudes_parametros add column if not exists drive_prog_raiz text;
update public.solicitudes_parametros set drive_prog_raiz = '11F40e12IsUnLLSAIjzXKxoEOnxuuAAae' where unidad = 'OSB';
create table if not exists public.drive_prog_carpetas (
  transaccion_id uuid primary key references public.transacciones(id) on delete cascade,
  unidad text not null, carpeta_id text not null, carpeta_url text, ruta text,
  origen text not null default 'app', sincronizado_en timestamptz,
  creado_en timestamptz not null default now(), creado_por uuid default auth.uid()
);
create unique index if not exists drive_prog_carpetas_carpeta_uq on public.drive_prog_carpetas (carpeta_id);
create table if not exists public.drive_prog_archivos (
  id uuid primary key default gen_random_uuid(),
  transaccion_id uuid not null references public.transacciones(id) on delete cascade,
  adjunto_id text not null, drive_file_id text not null, nombre text,
  creado_en timestamptz not null default now(), unique (transaccion_id, adjunto_id)
);
alter table public.drive_prog_carpetas enable row level security;
alter table public.drive_prog_archivos enable row level security;
create policy dpc_leer on public.drive_prog_carpetas for select to authenticated using (public.tiene_acceso_unidad(unidad));
create policy dpc_escribir on public.drive_prog_carpetas for all to authenticated
  using (public.puede_editar_unidad(unidad)) with check (public.puede_editar_unidad(unidad));
create policy dpa_leer on public.drive_prog_archivos for select to authenticated
  using (exists (select 1 from public.transacciones t where t.id = transaccion_id and public.tiene_acceso_unidad(t.unidad_detectada)));
create policy dpa_escribir on public.drive_prog_archivos for all to authenticated
  using (exists (select 1 from public.transacciones t where t.id = transaccion_id and public.puede_editar_unidad(t.unidad_detectada)))
  with check (exists (select 1 from public.transacciones t where t.id = transaccion_id and public.puede_editar_unidad(t.unidad_detectada)));
