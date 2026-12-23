-- v3.133.0: permiso "Finanzas" (Dashboard, Contratos y Facturas).
alter table public.perfiles add column if not exists ve_finanzas boolean not null default false;

create or replace function public.puede_ver_finanzas() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.es_admin or p.ve_finanzas from perfiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.puede_ver_finanzas() from anon, public;
grant execute on function public.puede_ver_finanzas() to authenticated;

drop policy if exists "finanzas_restriccion" on public.facturas_emitidas;
create policy "finanzas_restriccion" on public.facturas_emitidas as restrictive for all to authenticated
  using (puede_ver_finanzas()) with check (puede_ver_finanzas());
drop policy if exists "finanzas_restriccion" on public.contratos_cliente;
create policy "finanzas_restriccion" on public.contratos_cliente as restrictive for all to authenticated
  using (puede_ver_finanzas()) with check (puede_ver_finanzas());
drop policy if exists "finanzas_restriccion" on public.contratos_cliente_modificaciones;
create policy "finanzas_restriccion" on public.contratos_cliente_modificaciones as restrictive for all to authenticated
  using (puede_ver_finanzas()) with check (puede_ver_finanzas());

create or replace function public.contratos_para_transaccion(p_unidad text)
returns table(id uuid, numero text, unidad text, status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.numero, c.unidad, c.status from contratos_cliente c
   where c.unidad = p_unidad and tiene_acceso_unidad(p_unidad)
   order by c.numero;
$$;
revoke execute on function public.contratos_para_transaccion(text) from anon, public;
grant execute on function public.contratos_para_transaccion(text) to authenticated;

create or replace function public.admin_guardar_finanzas(p_usuario text, p_valor boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede cambiar los permisos de un usuario.';
  end if;
  update perfiles set ve_finanzas = coalesce(p_valor, false) where id::text = p_usuario;
  if not found then raise exception 'No se encontró ese usuario.'; end if;
end $$;
revoke execute on function public.admin_guardar_finanzas(text, boolean) from anon, public;
grant execute on function public.admin_guardar_finanzas(text, boolean) to authenticated;

create or replace function public.perfiles_proteger_permisos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.es_admin := false;
    new.permisos := '{}'::jsonb;
    new.ve_finanzas := false;
    return new;
  end if;
  if new.permisos is distinct from old.permisos
     or new.unidades_permitidas is distinct from old.unidades_permitidas
     or new.regiones_permitidas is distinct from old.regiones_permitidas
     or new.ve_finanzas is distinct from old.ve_finanzas
     or new.es_admin is distinct from old.es_admin then
    raise exception 'Solo un administrador puede cambiar los permisos de un usuario.';
  end if;
  return new;
end $$;
