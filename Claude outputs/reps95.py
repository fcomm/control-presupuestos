rep('''function polizaVieja(t) {
  if (!t.poliza_generada_en || !t.updated_at) return false;
  return new Date(t.updated_at) - new Date(t.poliza_generada_en) > 60000;
}''','''/* v3.95.0: firma de lo que el REG muestra. El REG solo está viejo si esto cambió;
   marcarla enviada, reportada, ligar su carpeta, etc. ya no obliga a rehacerlo.
   DEBE coincidir con la función firma_poliza() de la base (86/87-poliza-firma.sql). */
const CAMPOS_FIRMA_POLIZA = ["folio_transaccion", "dia", "unidad_detectada", "smi", "solicitante", "area", "proveedor",
  "proveedor_id", "concepto_detallado", "moneda", "partida_id", "proyecto", "zona", "categoria", "folio_compra_sae",
  "folio_factura", "forma_pago", "metodo_pago", "status", "fecha_pago", "referencia_pago", "motivo_cancelacion"];
function firmaPoliza(t) {
  return [
    ...CAMPOS_FIRMA_POLIZA.map((k) => String(t[k] ?? "").trim()),
    String(Math.round((Number(t.importe) || 0) * 100)),
    t.cancelada_en ? "C" : "",
  ].join("|");
}
function polizaVieja(t) {
  if (!t.poliza_generada_en) return false;
  if (t.poliza_firma) return firmaPoliza(t) !== t.poliza_firma;
  // REG anterior a la firma: regla de antes (se rehace una vez y ya queda con firma).
  if (!t.updated_at) return false;
  return new Date(t.updated_at) - new Date(t.poliza_generada_en) > 60000;
}''')
rep('''  await transaccionesApi.update(t.id, { poliza_generada_en: new Date().toISOString() });
}''','''  await transaccionesApi.update(t.id, { poliza_generada_en: new Date().toISOString(), poliza_firma: firmaPoliza(t) });
}''')
rep('''      paso = "marcar como enviadas";
      const ahora = new Date().toISOString();
      for (const t of trans) await transaccionesApi.update(t.id, { enviado_pagos_at: ahora });''','''      paso = "marcar como enviadas";
      const ahora = new Date().toISOString();
      // v3.95.0: todas de una vez (antes, una por una).
      await transaccionesApi.updateMany(trans.map((t) => t.id), { enviado_pagos_at: ahora });''')
