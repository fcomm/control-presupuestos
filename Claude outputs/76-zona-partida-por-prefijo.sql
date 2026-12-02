-- 76 (YA APLICADO 01/12/2026): la Zona de una partida sigue al prefijo de su nombre.
create or replace function public.zona_partida_por_prefijo()
returns trigger language plpgsql as $$
declare
  pref text := split_part(coalesce(new.concepto,''), '-', 1);
  zn text := upper(translate(trim(coalesce(new.zona,'')), 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU'));
begin
  if pref = 'QRO' and zn not in ('QUERETARO','QRO') then new.zona := 'Queretaro';
  elsif pref = 'PR' and zn not in ('POZA RICA','COTAXTLA','ALTAMIRA','CERRO AZUL','TAMAULIPAS') then new.zona := 'Poza Rica';
  elsif pref = 'PAR' and zn not in ('PARAISO','VILLA HERMOSA') then new.zona := 'Paraiso';
  elsif pref = 'CDMX' and zn <> 'CDMX' then new.zona := 'CDMX';
  end if;
  return new;
end $$;
drop trigger if exists trg_zona_partida_por_prefijo on public.partidas;
create trigger trg_zona_partida_por_prefijo
  before insert or update of concepto, zona on public.partidas
  for each row execute function public.zona_partida_por_prefijo();
update public.partidas set zona = zona;
update public.partidas set concepto = concepto where coalesce(zona,'') = '';
