rep('''    const ctaDest = (plano.match(/Cuenta Beneficiaria\\s*\\/\\s*Cargo\\s+(\\d{10,18})\\b/i) || [])[1] || null;''','''    /* v3.131.0: en "Pagos a Terceros" (mismo banco) la cuenta destino viene como Sucursal / Cuenta
       en dos columnas (destino primero): "Sucursal 9041 213 Cuenta 5636279 7245771" → 9041/5636279. */
    const sucCtaOp = plano.match(/\\bSucursal\\s+(\\d{1,4})\\s+\\d{1,4}\\s+Cuenta\\s+(\\d{4,11})\\b/i);
    const ctaDest = (plano.match(/Cuenta Beneficiaria\\s*\\/\\s*Cargo\\s+(\\d{10,18})\\b/i) || [])[1]
      || (sucCtaOp ? `${sucCtaOp[1]}/${sucCtaOp[2]}` : null);''')
rep('''    const conceptoOp = ((plano.match(/Concepto del Pago\\s+(.+?)\\s*(?:Nombre del Beneficiario|Informacion de liga|$)/i) || [])[1] || "").trim() || null;''','''    const conceptoOp = ((plano.match(/Concepto del Pago\\s+(.+?)\\s*(?:Nombre del Beneficiario|Informacion de liga|$)/i) || [])[1] || "").trim()
      || tras(/^Concepto$/i) || null;''')
rep('''        && r2(t.importe) > 0 && r2(t.importe) < p.importe
        && (cuentaCoincideCP(p.cuenta_destino, ctasDe(t))''','''        && r2(t.importe) > 0 && Math.round(r2(t.importe) * 100) <= Math.round(p.importe * 100) + 8
        && (cuentaCoincideCP(p.cuenta_destino, ctasDe(t))''')
rep('''        for (const xs of grupos.values()) {
          if (xs.length < 2) continue;''','''        for (const xs of grupos.values()) {
          // v3.131.0: también de una sola transacción (cuenta o nombre + importe con 1 centavo de redondeo).''')
rep('''          r.por = `suma de ${ts.length} transacciones del mismo beneficiario` + (difC ? ` (diferencia de redondeo de ${(Math.abs(difC) / 100).toFixed(2)})` : "");
          ts.forEach((t) => usados.add(t.id)); continue;
        }
      }''','''          r.por = (ts.length === 1 ? "importe y beneficiario" : `suma de ${ts.length} transacciones del mismo beneficiario`)
            + (difC ? ` (diferencia de redondeo de ${(Math.abs(difC) / 100).toFixed(2)})` : "");
          ts.forEach((t) => usados.add(t.id)); continue;
        }
      }''')
