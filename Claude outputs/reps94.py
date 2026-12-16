rep('''    const yaPag = unoClaro(pag.filter((c) => c.fuerte && c.dias <= 5));
    if (yaPag) {''','''    /* v3.94.0: una transferencia que paga VARIAS transacciones del mismo proveedor
       (p. ej. 6,125 + 2,195 = 8,320). Se busca la combinación de 2 a 5 pendientes del
       beneficiario (por cuenta o nombre) que sume exacto el importe. Solo si hay UNA. */
    if (!pend.length) {
      const delBenef = vigentes.filter((t) => !usados.has(t.id) && t.status !== "Pagado" && mismaMoneda(t.moneda, p.moneda)
        && r2(t.importe) > 0 && r2(t.importe) < p.importe
        && (cuentaCoincideCP(p.cuenta_destino, ctasDe(t))
          || Math.max(nombreCoincideCP(p.beneficiario, t.proveedor), nombreCoincideCP(p.beneficiario, provPorId.get(t.proveedor_id)?.nombre)) >= 0.6))
        .sort((a, b) => r2(b.importe) - r2(a.importe));
      if (delBenef.length >= 2 && delBenef.length <= 18) {
        const combos = [];
        const meta = Math.round(p.importe * 100);
        const buscar = (desde, suma, elegidas) => {
          if (combos.length > 2) return;
          if (suma === meta && elegidas.length >= 2) { combos.push([...elegidas]); return; }
          if (elegidas.length >= 5 || suma >= meta) return;
          for (let j = desde; j < delBenef.length; j++) {
            elegidas.push(delBenef[j]);
            buscar(j + 1, suma + Math.round(r2(delBenef[j].importe) * 100), elegidas);
            elegidas.pop();
          }
        };
        buscar(0, 0, []);
        if (combos.length === 1) {
          const ts = combos[0].sort((a, b) => String(a.folio_transaccion).localeCompare(String(b.folio_transaccion)));
          r.estado = "pagar"; r.t = ts[0]; r.ts = ts;
          r.por = `suma de ${ts.length} transacciones del mismo beneficiario`;
          ts.forEach((t) => usados.add(t.id)); continue;
        }
        if (combos.length > 1) {
          r.estado = "revisar";
          r.motivo = `El importe coincide con la suma de varias combinaciones de transacciones de este beneficiario (p. ej. ${combos[0].map((t) => t.folio_transaccion).join(" + ")}). Revísalo a mano.`;
          continue;
        }
      }
    }
    const yaPag = unoClaro(pag.filter((c) => c.fuerte && c.dias <= 5));
    if (yaPag) {''')
rep('''            r.hecho = await aplicar(r, r.t);
            r.estado = r.estado === "pagar" ? "pagado" : "adjuntado";''','''            if (r.ts?.length > 1) {
              // Un comprobante para varias: se aplica a cada una (cada una lleva su copia).
              r.hechos = [];
              for (const t of r.ts) r.hechos.push({ t, hecho: await aplicar(r, t) });
              r.hecho = r.hechos[0].hecho;
            } else {
              r.hecho = await aplicar(r, r.t);
            }
            r.estado = r.estado === "pagar" ? "pagado" : "adjuntado";''')
rep('''      try { enDrive = await pasarADrive(resultado.filter((r) => r.hecho).map((r) => r.t?.id)); }''','''      try { enDrive = await pasarADrive(resultado.filter((r) => r.hecho).flatMap((r) => (r.ts?.length ? r.ts.map((t) => t.id) : [r.t?.id]))); }''')
rep('''  const deshacer = async (fila) => {
    const { hecho } = fila;
    if (!hecho || !confirm(`¿Deshacer ${fila.t?.folio_transaccion || ""}? ${hecho.marcar ? "Vuelve a quedar como no pagada y " : ""}se quita el comprobante que se le adjuntó.`)) return;
    setTrabajando("Deshaciendo…");
    try {
      if (hecho.marcar) await transaccionesApi.update(fila.t.id, hecho.previo);
      if (hecho.adjId) {
        const { data } = await supabase.from("adjuntos").select("*").eq("id", hecho.adjId).maybeSingle();
        if (data) await borrarAdjunto(data);
      }
      await supabase.from("comprobantes_pago").delete().eq("id", hecho.logId);''','''  const deshacer = async (fila) => {
    const { hecho } = fila;
    const lista = fila.hechos?.length ? fila.hechos : (hecho ? [{ t: fila.t, hecho }] : []);
    if (!lista.length || !confirm(`¿Deshacer ${lista.map((x) => x.t?.folio_transaccion || "").join(", ")}? ${lista.some((x) => x.hecho.marcar) ? "Vuelve(n) a quedar como no pagada(s) y " : ""}se quita el comprobante que se le(s) adjuntó.`)) return;
    setTrabajando("Deshaciendo…");
    try {
      for (const { t, hecho: h } of lista) {
        if (h.marcar) await transaccionesApi.update(t.id, h.previo);
        if (h.adjId) {
          const { data } = await supabase.from("adjuntos").select("*").eq("id", h.adjId).maybeSingle();
          if (data) await borrarAdjunto(data);
        }
        await supabase.from("comprobantes_pago").delete().eq("id", h.logId);
      }''')
rep('''      setFilas((fs) => fs.map((f) => f.key === fila.key ? { ...f, estado: "deshecho", hecho: null, motivo: "Se deshizo." } : f));''','''      setFilas((fs) => fs.map((f) => f.key === fila.key ? { ...f, estado: "deshecho", hecho: null, hechos: null, motivo: "Se deshizo." } : f));''')
rep('''                      {f.t && f.estado !== "revisar" && (
                        <div><b>{f.t.folio_transaccion}</b> · {f.t.proveedor}{f.por ? <span style={{ color: T.textFaint }}> · por {f.por}</span> : null}</div>
                      )}''','''                      {f.t && f.estado !== "revisar" && (f.ts?.length > 1 ? (
                        <div>
                          {f.ts.map((t) => (
                            <div key={t.id}><b>{t.folio_transaccion}</b> · {t.proveedor} · <span style={{ fontFamily: T.fontMono }}>{money(t.importe, t.moneda)}</span></div>
                          ))}
                          <span style={{ color: T.textFaint }}>por {f.por}</span>
                        </div>
                      ) : (
                        <div><b>{f.t.folio_transaccion}</b> · {f.t.proveedor}{f.por ? <span style={{ color: T.textFaint }}> · por {f.por}</span> : null}</div>
                      ))}''')
