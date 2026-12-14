rep('''  const leerYReconocer = async () => {
    if (!archivos.length) return;''','''  /* v3.83.0: el comprobante se pasa también a la carpeta de Drive de la transacción
     (Programaciones de Pago), si ya tiene una ligada. Devuelve un texto para el aviso. */
  const pasarADrive = async (txIds) => {
    const ids = [...new Set(txIds.filter(Boolean))];
    if (!ids.length) return "";
    const { data: ligas } = await supabase.from("drive_prog_carpetas").select("transaccion_id").in("transaccion_id", ids);
    const conCarpeta = (ligas || []).map((x) => x.transaccion_id);
    let ok = 0; const fallas = [];
    for (const [k, id] of conCarpeta.entries()) {
      setTrabajando(`Pasando a la carpeta de Drive ${k + 1} de ${conCarpeta.length}…`);
      const folio = transPorId(id)?.folio_transaccion || "";
      try {
        const r = await invocarDrive({ accion: "sincronizar", transaccion_id: id });
        if (r?.errores?.length) fallas.push(`${folio}: ${r.errores[0]}`); else ok++;
      } catch (e) { fallas.push(`${folio}: ${e.message || e}`); }
    }
    const sin = ids.length - conCarpeta.length;
    return (conCarpeta.length ? ` Carpeta de Drive: ${ok} actualizada(s)` : "")
      + (fallas.length ? `, ${fallas.length} con problema (${fallas.slice(0, 3).join("; ")}${fallas.length > 3 ? "…" : ""})` : "")
      + (conCarpeta.length ? "." : "")
      + (sin ? ` ${sin} sin carpeta ligada: se pasa cuando le crees o ligues la suya.` : "");
  };

  const leerYReconocer = async () => {
    if (!archivos.length) return;''')
rep('''      setFilas(resultado);
      setArchivos([]);
      const n = (e) => resultado.filter((r) => r.estado === e).length;
      setAviso({ tono: n("error") ? "red" : "teal",
        texto: `${n("pagado")} marcada(s) como Pagada, ${n("adjuntado")} con comprobante adjuntado, ${n("revisar")} por revisar, `
          + `${n("sin_transaccion")} sin transacción${n("error") ? `, ${n("error")} con error` : ""}.` });''','''      setFilas(resultado);
      setArchivos([]);
      const n = (e) => resultado.filter((r) => r.estado === e).length;
      let enDrive = "";
      try { enDrive = await pasarADrive(resultado.filter((r) => r.hecho).map((r) => r.t?.id)); }
      catch (e) { enDrive = ` No se pudo pasar a Drive: ${e.message || e}.`; }
      setAviso({ tono: n("error") ? "red" : "teal",
        texto: `${n("pagado")} marcada(s) como Pagada, ${n("adjuntado")} con comprobante adjuntado, ${n("revisar")} por revisar, `
          + `${n("sin_transaccion")} sin transacción${n("error") ? `, ${n("error")} con error` : ""}.` + enDrive });''')
rep('''      const hecho = await aplicar(fila, t);
      setFilas((fs) => fs.map((f) => f.key === fila.key
        ? { ...f, t, hecho, estado: hecho.marcar ? "pagado" : "adjuntado", motivo: null } : f));''','''      const hecho = await aplicar(fila, t);
      setFilas((fs) => fs.map((f) => f.key === fila.key
        ? { ...f, t, hecho, estado: hecho.marcar ? "pagado" : "adjuntado", motivo: null } : f));
      try { const txt = await pasarADrive([t.id]); if (txt) setAviso({ tono: /problema/.test(txt) ? "red" : "teal", texto: `${t.folio_transaccion}:${txt}` }); }
      catch { /* el comprobante ya quedó en la transacción; Sincronizar lo pasa después */ }''')
