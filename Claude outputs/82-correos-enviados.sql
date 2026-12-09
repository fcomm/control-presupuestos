-- v3.59.0: bitácora de correos enviados desde la app (Programaciones de Pago por Gmail). Aplicado en Supabase.
create table if not exists public.correos_enviados (
  id uuid primary key default gen_random_uuid(),
  unidad text not null, tipo text not null, referencia_id text,
  para text, cc text, cco text, asunto text, gmail_id text,
  enviado_por uuid default auth.uid(), enviado_en timestamptz not null default now()
);
create index if not exists correos_enviados_ref_idx on public.correos_enviados (tipo, referencia_id);
alter table public.correos_enviados enable row level security;
create policy ce_leer on public.correos_enviados for select to authenticated using (public.tiene_acceso_unidad(unidad));
create policy ce_insertar on public.correos_enviados for insert to authenticated with check (public.puede_editar_unidad(unidad));

-- v3.60.0: configuración de correo por compañía (Catálogo › Correos).
alter table public.solicitudes_parametros
  add column if not exists correo_remitente text,
  add column if not exists correo_envio_habilitado boolean not null default false,
  add column if not exists correo_prog_para text,
  add column if not exists correo_prog_cc text,
  add column if not exists correo_prog_cco text,
  add column if not exists correo_prog_saludo text;
update public.solicitudes_parametros set correo_remitente = 'francisco.munoz@osbog.com', correo_envio_habilitado = true where unidad = 'OSB';
update public.solicitudes_parametros set correo_remitente = 'francisco.munoz@ctxmx.com', correo_envio_habilitado = false where unidad = 'CTM';
update public.solicitudes_parametros set correo_remitente = 'francisco.munoz@integron.com.mx', correo_envio_habilitado = false where unidad = 'ISE';
update public.solicitudes_parametros set correo_remitente = 'compras@ctech9.com', correo_envio_habilitado = false where unidad = 'CT';
