rep('''      if (delBenef.length >= 2 && delBenef.length <= 18) {
        const combos = [];
        const meta = Math.round(p.importe * 100);''','''      /* v3.129.0: primero los grupos naturales — todas las pendientes del beneficiario de una
         misma compra SAE, o de un mismo día de pago — sin límite de cuántas son (p. ej. las 8
         facturas de PQ008500 en una sola transferencia). Si exactamente un grupo cuadra
         (con el redondeo de 1 centavo por transacción), se toma. */
      {
        const meta = Math.round(p.importe * 100);
        const grupos = new Map();
        for (const t of delBenef) {
          for (const k of [t.folio_compra_sae && `f:${String(t.folio_compra_sae).trim().toUpperCase()}`, t.dia && `d:${t.dia}`].filter(Boolean)) {
            if (!grupos.has(k)) grupos.set(k, []);
            grupos.get(k).push(t);
          }
        }
        const cuadran = new Map();
        for (const xs of grupos.values()) {
          if (xs.length < 2) continue;
          const suma = xs.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0);
          if (Math.abs(suma - meta) <= xs.length) cuadran.set(xs.map((t) => t.id).sort().join(","), xs);
        }
        if (cuadran.size === 1) {
          const ts = [...cuadran.values()][0].sort((a, b) => String(a.folio_transaccion).localeCompare(String(b.folio_transaccion)));
          const difC = ts.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0) - meta;
          r.estado = "pagar"; r.t = ts[0]; r.ts = ts;
          r.por = `suma de ${ts.length} transacciones del mismo beneficiario` + (difC ? ` (diferencia de redondeo de ${(Math.abs(difC) / 100).toFixed(2)})` : "");
          ts.forEach((t) => usados.add(t.id)); continue;
        }
      }
      if (delBenef.length >= 2 && delBenef.length <= 18) {
        const combos = [];
        const maxN = delBenef.length <= 12 ? 8 : 5;
        const meta = Math.round(p.importe * 100);''')
rep('''          if (elegidas.length >= 5 || suma > meta + 5) return;''','''          if (elegidas.length >= maxN || suma > meta + maxN) return;''')
