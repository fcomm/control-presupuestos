-- v3.95.0 firma del REG (ver firmaPoliza en App.jsx)
alter table public.transacciones add column if not exists poliza_firma text;
-- funcion firma_poliza(t) y backfill aplicados por migracion "poliza_firma" en Supabase.
