rep('''          if (suma === meta && elegidas.length >= 2) { combos.push([...elegidas]); return; }
          if (elegidas.length >= 5 || suma >= meta) return;''','''          /* v3.127.0: se aceptan diferencias de redondeo de hasta 1 centavo por transacción
             (3 transacciones: hasta 3 centavos), porque el banco redondea el total. */
          if (elegidas.length >= 2 && Math.abs(suma - meta) <= elegidas.length) { combos.push([...elegidas]); return; }
          if (elegidas.length >= 5 || suma > meta + 5) return;''')
rep('''          r.por = `suma de ${ts.length} transacciones del mismo beneficiario`;''','''          const difC = Math.round(ts.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0) - Math.round(p.importe * 100));
          r.por = `suma de ${ts.length} transacciones del mismo beneficiario` + (difC ? ` (diferencia de redondeo de ${(Math.abs(difC) / 100).toFixed(2)})` : "");''')
