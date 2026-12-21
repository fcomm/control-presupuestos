rep('''  if (ins.error) {
    await supabase.storage.from(BUCKET_ADJUNTOS).remove([ruta]);
    throw ins.error;
  }
  return id;
}''','''  if (ins.error) {
    await supabase.storage.from(BUCKET_ADJUNTOS).remove([ruta]);
    throw ins.error;
  }
  /* v3.113.0: lo de una transacción ya no pasa por el expediente: si la transacción tiene carpeta
     del día, sube ahí en cuanto termina de adjuntarse (y se borra del búfer); si no, espera en
     Supabase hasta que la tenga. El REG sigue yendo a su expediente. */
  if (entidad === "transaccion" && categoria !== "reg") programarSubidaDrive(entidadId);
  return id;
}
const subidasDrive = new Map();
function programarSubidaDrive(txId) {
  clearTimeout(subidasDrive.get(txId));
  subidasDrive.set(txId, setTimeout(() => {
    subidasDrive.delete(txId);
    invocarDrive({ accion: "subir_pendientes", transaccion_id: txId }).catch(() => { /* se reintenta al sincronizar */ });
  }, 1500));
}''')
