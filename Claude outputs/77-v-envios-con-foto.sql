-- v3.49.0: qué envíos (Autorizaciones Semanales y Programaciones de Pago) tienen fotografía guardada.
create or replace view public.v_envios_con_foto with (security_invoker = true) as
select 'semanal'::text as tipo, reporte_id::text as id, count(*)::int as n from public.reportes_oficiales_detalle group by reporte_id
union all
select 'pagos', envio_id::text, count(*)::int from public.envios_pagos_detalle group by envio_id;
grant select on public.v_envios_con_foto to authenticated;
