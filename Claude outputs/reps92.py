rep('''  const enRangoExp = (t) => (!expDesde || String(t.dia || "") >= expDesde) && (!expHasta || (t.dia && String(t.dia) <= expHasta));''','''  /* v3.92.0: el Excel de transacciones va subordinado a la semana elegida arriba
     (lunes a viernes, por día de pago), sin rango de fechas propio. */
  const enRangoExp = (t) => !!t.dia && String(t.dia) >= semanaOf && String(t.dia) <= finSemanaOf;''')
rep('''    if (!base.length) { alert("No hay transacciones en el filtro actual y el rango de fechas elegido."); return; }''','''    if (!base.length) { alert(`No hay transacciones del filtro actual en la semana del ${semanaOf} al ${finSemanaOf}.`); return; }''')
rep('''              {/* v3.43.1: fechas y botones en una sola fila */}
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                <Field label="Desde (día de pago)" style={{ width: 170 }}>
                  <TextInput type="date" value={expDesde} onChange={(e) => setExpDesde(e.target.value)} />
                </Field>
                <Field label="Hasta" style={{ width: 170 }}>
                  <TextInput type="date" value={expHasta} onChange={(e) => setExpHasta(e.target.value)} />
                </Field>
                {(expDesde || expHasta) && (
                  <Button variant="ghost" onClick={() => { setExpDesde(""); setExpHasta(""); }} title="Quitar el rango de fechas">✕</Button>
                )}
                <div style={{ width: 8 }} />''','''              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: T.textDim }}>
                  Semana del <b style={{ color: T.text }}>{fmtFecha(semanaOf)}</b> al <b style={{ color: T.text }}>{fmtFecha(finSemanaOf)}</b> (la elegida arriba)
                </span>
                <div style={{ flex: 1 }} />''')
rep('''                    {expDesde || expHasta ? ` · ${nExpRango} de ${transEnriquecidas.length} del filtro caen en el rango` : " · sin rango de fechas"}''','''                    {` · ${nExpRango} de ${transEnriquecidas.length} del filtro caen en la semana`}''')
rep('''<div style={{ fontSize: 11.5, color: T.textFaint, padding: "10px 0" }}>No hay transacciones con el filtro y el rango actuales.</div>''','''<div style={{ fontSize: 11.5, color: T.textFaint, padding: "10px 0" }}>No hay transacciones del filtro actual en esa semana.</div>''')
