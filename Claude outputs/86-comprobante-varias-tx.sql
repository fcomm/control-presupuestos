-- v3.94.0 un comprobante puede pagar varias transacciones
drop index if exists public.comprobantes_pago_unico;
create unique index comprobantes_pago_unico on public.comprobantes_pago (unidad, autorizacion, importe, fecha, transaccion_id) where (autorizacion is not null);
