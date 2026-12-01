-- 75: Regla "la partida es del mes del Día de la transacción" (opción A).
-- Se valida al crear una transacción y cuando cambia su Día o su partida. No revisa retroactivamente las que ya estaban así
-- mientras nadie les cambie esos campos. Exentas: parcialidades PPD (siguen a
-- su compra) y canceladas. También exige que la partida sea de la misma compañía.
create or replace function public.validar_mes_partida()
returns trigger language plpgsql as $$
declare
  p record;
  meses text[] := array['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  mes_tx text;
begin
  if new.partida_id is null or new.transaccion_padre_id is not null or new.cancelada_en is not null or new.dia is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.partida_id is not distinct from old.partida_id
     and new.dia is not distinct from old.dia then
    return new;
  end if;
  select mes, anio, unidad, concepto, folio into p from partidas where id = new.partida_id;
  if not found then return new; end if;
  if new.unidad_detectada is not null and p.unidad is distinct from new.unidad_detectada then
    raise exception 'La partida % (%) es de %, y la transacción es de %.', p.folio, p.concepto, p.unidad, new.unidad_detectada
      using errcode = 'P0001';
  end if;
  mes_tx := meses[extract(month from new.dia)::int];
  if p.anio is distinct from extract(year from new.dia)::int or p.mes is distinct from mes_tx then
    raise exception 'La partida % (%) es de % %, y el Día de la transacción es del %. Usa una partida de % %.',
      p.folio, p.concepto, p.mes, p.anio, to_char(new.dia, 'DD/MM/YYYY'), mes_tx, extract(year from new.dia)::int
      using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_validar_mes_partida on public.transacciones;
create trigger trg_validar_mes_partida
  before insert or update on public.transacciones
  for each row execute function public.validar_mes_partida();
