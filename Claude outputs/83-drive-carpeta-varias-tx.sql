-- v3.71.0: una carpeta de Drive puede guardar varias transacciones.
drop index if exists public.drive_prog_carpetas_carpeta_uq;
create index if not exists drive_prog_carpetas_carpeta_idx on public.drive_prog_carpetas (carpeta_id);
