-- v3.141.0: si el folio de compra SAE es ANTICIPO y no hay folio de factura, el folio de factura es NA.
create or replace function public.tx_anticipo_factura_na() returns trigger
language plpgsql set search_path = public as $$
begin
  if upper(btrim(coalesce(new.folio_compra_sae, ''))) = 'ANTICIPO' and btrim(coalesce(new.folio_factura, '')) = '' then
    new.folio_factura := 'NA';
  end if;
  return new;
end $$;
drop trigger if exists tx_anticipo_factura_na on public.transacciones;
create trigger tx_anticipo_factura_na before insert or update of folio_compra_sae, folio_factura on public.transacciones
  for each row execute function public.tx_anticipo_factura_na();
