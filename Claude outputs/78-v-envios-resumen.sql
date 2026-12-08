-- v3.50.0: resumen por semana / día de los envíos, para paginar en el servidor.
create or replace view public.v_envios_resumen with (security_invoker = true) as
select 'semanal'::text as tipo, compania as unidad, periodo as clave, min(periodo_ini) as ini, max(periodo_fin) as fin,
       count(*)::int as revisiones, max(version) as ultima, max(enviado_en) as ultimo_envio
from public.reportes_oficiales where tipo = 'transacciones' group by compania, periodo
union all
select 'pagos', unidad, fecha_pago::text, fecha_pago, fecha_pago, count(*)::int, max(revision), max(enviado_en)
from public.envios_pagos group by unidad, fecha_pago;
grant select on public.v_envios_resumen to authenticated;
