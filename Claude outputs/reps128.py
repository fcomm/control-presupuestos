rep('''    const yaPag = unoClaro(pag.filter((c) => c.fuerte && c.dias <= 5));''','''    /* v3.128.0: si no cuadra exacto (ni con redondeo de centavos), se busca la suma de 1 a 5
       pendientes del mismo beneficiario más cercana al importe, con una diferencia de hasta
       $10 (o 0.5% si es menos). No se aplica sola: se PROPONE con la diferencia a la vista. */
    if (!pag.length || !pag.some((c) => c.fuerte)) {
      const tolC = Math.round(Math.min(10, p.importe * 0.005) * 100);
      const meta = Math.round(p.importe * 100);
      const delBenef = vigentes.filter((t) => !usados.has(t.id) && t.status !== "Pagado" && mismaMoneda(t.moneda, p.moneda)
        && r2(t.importe) > 0 && Math.round(r2(t.importe) * 100) <= meta + tolC
        && (cuentaCoincideCP(p.cuenta_destino, ctasDe(t))
          || Math.max(nombreCoincideCP(p.beneficiario, t.proveedor), nombreCoincideCP(p.beneficiario, provPorId.get(t.proveedor_id)?.nombre)) >= 0.6))
        .sort((a, b) => r2(b.importe) - r2(a.importe));
      if (tolC > 0 && delBenef.length && delBenef.length <= 18) {
        let mejores = []; let mejorDif = Infinity;
        const buscar = (desde, suma, elegidas) => {
          if (elegidas.length) {
            const dif = Math.abs(suma - meta);
            if (dif <= tolC) {
              if (dif < mejorDif) { mejorDif = dif; mejores = [[...elegidas]]; }
              else if (dif === mejorDif && mejores.length < 3) mejores.push([...elegidas]);
            }
          }
          if (elegidas.length >= 5 || suma > meta + tolC) return;
          for (let j = desde; j < delBenef.length; j++) {
            elegidas.push(delBenef[j]);
            buscar(j + 1, suma + Math.round(r2(delBenef[j].importe) * 100), elegidas);
            elegidas.pop();
          }
        };
        buscar(0, 0, []);
        if (mejores.length) {
          const ts = mejores[0].sort((a, b) => String(a.folio_transaccion).localeCompare(String(b.folio_transaccion)));
          const suma = ts.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0) / 100;
          const dif = Math.round((p.importe - suma) * 100) / 100;
          r.estado = "revisar"; r.propuesta = ts;
          r.motivo = `Propuesta: ${ts.length === 1 ? "esta transacción suma" : `estas ${ts.length} transacciones suman`} ${money(suma, p.moneda)} y el comprobante es por ${money(p.importe, p.moneda)}: `
            + `diferencia de ${money(Math.abs(dif), p.moneda)} (${dif > 0 ? "se pagó de más" : "se pagó de menos"}). Acéptala solo si es el pago correcto.`
            + (mejores.length > 1 ? " Hay otra combinación con la misma diferencia: revísalo." : "");
          continue;
        }
      }
    }
    const yaPag = unoClaro(pag.filter((c) => c.fuerte && c.dias <= 5));''')
rep('''  /* Deshacer: regresa el status y la fecha que tenía, retira el comprobante''','''  /* v3.128.0: aceptar la propuesta de una suma cercana (con diferencia): se marcan todas. */
  const aceptarPropuesta = async (fila) => {
    const ts = fila.propuesta || [];
    if (!ts.length) return;
    setTrabajando(`Aplicando ${ts.map((t) => t.folio_transaccion).join(", ")}…`);
    try {
      const hechos = [];
      for (const t of ts) hechos.push({ t, hecho: await aplicar(fila, t) });
      setFilas((fs) => fs.map((f) => f.key === fila.key
        ? { ...f, t: ts[0], ts, hechos, hecho: hechos[0].hecho, estado: hechos[0].hecho.marcar ? "pagado" : "adjuntado",
            por: `propuesta aceptada (${f.motivo?.match(/diferencia de [^(]+/)?.[0]?.trim() || "con diferencia"})`, motivo: null, propuesta: null } : f));
      try { await pasarADrive(ts.map((t) => t.id)); } catch { /* Sincronizar lo pasa después */ }
    } catch (err) {
      setFilas((fs) => fs.map((f) => f.key === fila.key ? { ...f, motivo: err.message || String(err) } : f));
    } finally {
      setTrabajando(null);
    }
  };

  /* Deshacer: regresa el status y la fecha que tenía, retira el comprobante''')
rep('''                      {ops && (
                        <select value={eleccion[f.key] || ""}''','''                      {f.estado === "revisar" && f.propuesta?.length > 0 && (
                        <div style={{ marginBottom: 6, padding: "6px 8px", borderRadius: 6, background: `${T.amber || T.accent}14`, border: `1px dashed ${T.amber || T.accent}88` }}>
                          {f.propuesta.map((t) => (
                            <div key={t.id}><b>{t.folio_transaccion}</b> · {t.proveedor} · <span style={{ fontFamily: T.fontMono }}>{money(t.importe, t.moneda)}</span></div>
                          ))}
                        </div>
                      )}
                      {ops && (
                        <select value={eleccion[f.key] || ""}''')
rep('''                      {f.estado === "revisar" && (
                        <Button disabled={!!trabajando || !eleccion[f.key]} onClick={() => confirmar(f)}>''','''                      {f.estado === "revisar" && f.propuesta?.length > 0 && !eleccion[f.key] && (
                        <Button disabled={!!trabajando} onClick={() => aceptarPropuesta(f)}
                          title="Marca como Pagadas las transacciones propuestas y le adjunta el comprobante a cada una">
                          Aceptar propuesta{f.propuesta.length > 1 ? ` (${f.propuesta.length})` : ""}
                        </Button>
                      )}
                      {f.estado === "revisar" && !(f.propuesta?.length > 0 && !eleccion[f.key]) && (
                        <Button disabled={!!trabajando || !eleccion[f.key]} onClick={() => confirmar(f)}>''')
