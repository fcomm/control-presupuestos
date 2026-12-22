-- v3.117.0 (aplicado en Supabase el 22/12/26): restricción por región
alter table public.perfiles add column if not exists regiones_permitidas text[];
-- region_permitida(unidad, zona): admin o sin regiones = todo; sin zona = visible;
-- si la zona pertenece (zonas.grupo) a una región fuera de la lista, se oculta.
-- Política restrictiva en transacciones: region_restriccion (for all, using/with check).
-- admin_guardar_regiones(p_usuario, p_regiones) y trigger perfiles_proteger_permisos protege la columna.
