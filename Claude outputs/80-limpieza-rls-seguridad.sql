-- 2026-12-08: limpieza de rendimiento y seguridad (aplicado en Supabase).
alter policy perfiles_select_authenticated on public.perfiles using ((select auth.role()) = 'authenticated');
alter policy transaccion_notas_solo_propias on public.transaccion_notas using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
alter policy vu_all on public.vehiculo_ubicaciones using ((select auth.role()) = 'authenticated') with check ((select auth.role()) = 'authenticated');
alter policy vm_all on public.vehiculo_mantenimientos
  using (((select auth.role()) = 'authenticated') and exists (select 1 from public.vehiculos v where v.id = vehiculo_mantenimientos.vehiculo_id and public.puede_ver_vehiculo(v.compania)))
  with check (((select auth.role()) = 'authenticated') and exists (select 1 from public.vehiculos v where v.id = vehiculo_mantenimientos.vehiculo_id and public.puede_ver_vehiculo(v.compania)));
alter policy veh_write on public.vehiculos
  using (((select auth.role()) = 'authenticated') and public.puede_ver_vehiculo(compania))
  with check (((select auth.role()) = 'authenticated') and public.puede_ver_vehiculo(compania));
drop policy veh_select on public.vehiculos;
create index if not exists transacciones_solicitud_concepto_idx on public.transacciones (solicitud_concepto_id);
alter view public.v_reportado set (security_invoker = true);
alter view public.vehiculos_posibles_duplicados set (security_invoker = true);
do $$ declare r record; begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('set_updated_at','mes_espanol','contratos_unidad_permitida','solicitud_folio_armar',
      'validar_compra_ppd','propagar_padre_ppd','sincronizar_padre_ppd','clave_area','validar_cuenta_proveedor','validar_mes_partida','zona_partida_por_prefijo')
  loop execute format('alter function %s set search_path = public', r.f); end loop;
end $$;
revoke execute on function public.admin_guardar_permisos(text, text[], jsonb) from anon, public;
revoke execute on function public.revision_compras_sae_vaciar(text) from anon, public;
revoke execute on function public.smi_sincronizar_pagado(text) from anon, public;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
revoke execute on function public.normalizar_area() from anon, authenticated, public;
revoke execute on function public.perfiles_proteger_permisos() from anon, authenticated, public;
revoke execute on function public.trg_smi_pagado() from anon, authenticated, public;
