rep('''    const ids = [id, ...hijasDe(t).filter((h) => !estaCancelada(h)).map((h) => h.id)];
    const next = new Set(prev);
    if (prev.has(id)) ids.forEach((x) => next.delete(x));''','''    /* v3.107.0: al marcar solo arrastra las parcialidades que pasan los filtros de la lista
       (antes también las pagadas u ocultas, y la cuenta no cuadraba con lo que se veía).
       Al desmarcar sí quita todas. */
    const visibles = (hijasVisibles[id] || []).filter((h) => !estaCancelada(h)).map((h) => h.id);
    const todas = hijasDe(t).map((h) => h.id);
    const ids = prev.has(id) ? [id, ...todas] : [id, ...visibles];
    const next = new Set(prev);
    if (prev.has(id)) ids.forEach((x) => next.delete(x));''')
rep('''            <span style={{ fontSize: 12.5, color: T.text }}>{seleccionadas.size} seleccionada(s)</span>''','''            <span style={{ fontSize: 12.5, color: T.text }}>
              {seleccionadas.size} seleccionada(s)
              {(() => {
                const sel = transUnidad.filter((t) => seleccionadas.has(t.id));
                const parc = sel.filter((t) => t.transaccion_padre_id).length;
                const ppd = sel.filter((t) => t.es_padre).length;
                return parc || ppd
                  ? <span style={{ color: T.textDim }}> · {sel.length - parc - ppd} sueltas{ppd ? `, ${ppd} compra(s) PPD` : ""}{parc ? `, ${parc} parcialidad(es)` : ""}</span>
                  : null;
              })()}
            </span>''')
