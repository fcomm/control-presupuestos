-- Borra por bloques las filas de sat_listas que no son del lote vigente de una fuente.
-- La llama actualizar_listas_sat.py (con la service key) después de cada carga.
create or replace function public.sat_listas_purgar(p_fuente text, p_max int default 50000)
returns int language plpgsql set search_path = public as $$
declare v_vig text; n int;
begin
  select lote_vigente::text into v_vig from sat_listas_fuentes where fuente = p_fuente;
  if v_vig is null then return 0; end if;
  delete from sat_listas where id in (
    select id from sat_listas where fuente = p_fuente and lote::text <> v_vig limit p_max);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sat_listas_purgar(text, int) from public, anon, authenticated;
grant execute on function public.sat_listas_purgar(text, int) to service_role;
