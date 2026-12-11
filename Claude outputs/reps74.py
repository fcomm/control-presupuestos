rep('''    const p = fila.pago;
    const marcar = t.status !== "Pagado";
    const fechaPago = p.fecha || hoyLocalISO();
    const log = await supabase.from("comprobantes_pago").insert({''','''    const p = fila.pago;
    const marcar = t.status !== "Pagado";
    const fechaPago = p.fecha || hoyLocalISO();
    /* v3.74.0: la hoja del PDF se prepara ANTES de escribir la bitácora. Si la herramienta de
       PDF no carga (p. ej. justo después de publicar una versión nueva, que recarga la página),
       no queda una bitácora huérfana que marque el pago como "Ya cargado" sin estar Pagado. */
    const pdfHoja = await paginaComoPdfCP(bytesPorArchivo.current.get(p.archivo), p.pagina, p.paginas);
    const log = await supabase.from("comprobantes_pago").insert({''')
rep('''      const pdf = await paginaComoPdfCP(bytesPorArchivo.current.get(p.archivo), p.pagina, p.paginas);
      const nombre = `CP ${t.folio_transaccion || t.id}${p.autorizacion ? ` AUT${p.autorizacion}` : ""}.pdf`;''','''      const pdf = pdfHoja;
      const nombre = `CP ${t.folio_transaccion || t.id}${p.autorizacion ? ` AUT${p.autorizacion}` : ""}.pdf`;''')
rep('''        const { data, error } = await supabase.from("comprobantes_pago").select("autorizacion,importe,fecha,transaccion_id")
          .eq("unidad", unidad).in("autorizacion", auts.slice(i, i + 200));
        if (error) {
          if (/does not exist|no existe/i.test(error.message || ""))
            throw new Error("Falta crear la tabla de comprobantes en la base (69-comprobantes-pago.sql). Avísale al administrador.");
          throw error;
        }
        (data || []).forEach((x) => yaCargados.set(claveCP({ ...x, importe: Number(x.importe) }), x.transaccion_id));''','''        const { data, error } = await supabase.from("comprobantes_pago").select("id,autorizacion,importe,fecha,transaccion_id,marco_pagado")
          .eq("unidad", unidad).in("autorizacion", auts.slice(i, i + 200));
        if (error) {
          if (/does not exist|no existe/i.test(error.message || ""))
            throw new Error("Falta crear la tabla de comprobantes en la base (69-comprobantes-pago.sql). Avísale al administrador.");
          throw error;
        }
        /* v3.74.0: una bitácora es huérfana si la carga se cortó a medias: se iba a marcar Pagada
           y la transacción no lo está, o no quedó el comprobante adjunto. Esas se borran y el
           pago se vuelve a reconocer, en vez de quedar como "Ya cargado" para siempre. */
        const txIds = [...new Set((data || []).map((x) => x.transaccion_id).filter(Boolean))];
        const conAdj = new Set();
        if (txIds.length) {
          const { data: adjs } = await supabase.from("adjuntos").select("entidad_id,nombre")
            .eq("entidad", "transaccion").eq("categoria", "comprobante").in("entidad_id", txIds);
          (adjs || []).forEach((a) => { const m = String(a.nombre || "").match(/AUT(\\d+)/); if (m) conAdj.add(`${a.entidad_id}|${m[1]}`); });
        }
        for (const x of (data || [])) {
          const t = transacciones.find((tt) => tt.id === x.transaccion_id);
          const huerfana = !t || (x.marco_pagado && t.status !== "Pagado") || !conAdj.has(`${x.transaccion_id}|${x.autorizacion}`);
          if (huerfana) { await supabase.from("comprobantes_pago").delete().eq("id", x.id); continue; }
          yaCargados.set(claveCP({ ...x, importe: Number(x.importe) }), x.transaccion_id);
        }''')
