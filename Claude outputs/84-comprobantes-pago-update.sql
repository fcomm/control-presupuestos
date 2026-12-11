-- v3.74.0: política de UPDATE para guardar adjunto_id en la bitácora de comprobantes.
drop policy if exists "comprobantes_pago: actualizar" on public.comprobantes_pago;
create policy "comprobantes_pago: actualizar" on public.comprobantes_pago for update to authenticated
  using (tiene_acceso_unidad(unidad) and puede_editar_unidad(unidad))
  with check (tiene_acceso_unidad(unidad) and puede_editar_unidad(unidad));
update public.comprobantes_pago c set adjunto_id = a.id
  from public.adjuntos a
 where c.adjunto_id is null and a.entidad = 'transaccion' and a.categoria = 'comprobante'
   and a.entidad_id::text = c.transaccion_id::text and c.autorizacion is not null
   and a.nombre like '%AUT' || c.autorizacion || '%';
