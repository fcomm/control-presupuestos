rep('''const filaPegarVacia = () => ({ _id: uid(), ...Object.fromEntries(COLS_PEGAR.map((c) => [c.key, ""])) });''','''const filaPegarVacia = () => ({ _id: uid(), ...Object.fromEntries(COLS_PEGAR.map((c) => [c.key, ""])) });

/* v3.86.0: proveedores del catálogo que se parecen al nombre que trae la fila.
   Puntúa por nombre normalizado (sin SA DE CV, acentos ni signos), palabras en común,
   uno contenido en el otro, y por el historial: si ese mismo texto ya se ligó antes a un
   proveedor en otra transacción, ese va primero. Devuelve [{ p, score, por }] de mayor a menor. */
function sugerirProveedoresPegar(texto, lista, historial) {
  const n = normProveedor(texto);
  if (!n) return [];
  const palabras = (s) => new Set(s.split(" ").filter((w) => w.length >= 3));
  const ta = palabras(n), ca = n.replace(/ /g, "");
  const res = [];
  for (const p of lista) {
    const m = normProveedor(p.nombre);
    if (!m) continue;
    let score = 0, por = "nombre parecido";
    if (m === n) { score = 1; por = "mismo nombre"; }
    else {
      const tb = palabras(m);
      const comunes = [...ta].filter((w) => tb.has(w)).length;
      if (comunes) score = 0.7 * comunes / Math.max(1, Math.min(ta.size, tb.size)) + 0.3 * comunes / Math.max(ta.size, tb.size, 1);
      const cb = m.replace(/ /g, "");
      if (ca.length >= 5 && cb.length >= 5 && (ca.includes(cb) || cb.includes(ca))) score = Math.max(score, 0.9);
    }
    const usos = historial.get(n)?.get(p.id) || 0;
    if (usos && score < 1) { score = Math.max(score, 0.95); por = `ya se usó ${usos} vez(es) con este nombre`; }
    if (score >= 0.5) res.push({ p, score, por });
  }
  return res.sort((a, b) => b.score - a.score || String(a.p.nombre).localeCompare(String(b.p.nombre))).slice(0, 6);
}''')
rep('''  const compraPorId = new Map(comprasPPD.map((c) => [c.t.id, c]));''','''  const compraPorId = new Map(comprasPPD.map((c) => [c.t.id, c]));
  /* v3.86.0: catálogo de proveedores de la compañía e historial "texto → proveedor" de sus transacciones. */
  const provsUnidad = useMemo(() => proveedores.filter((pv) => pv.unidad === unidad && pv.nombre), [proveedores, unidad]);
  const historialProv = useMemo(() => {
    const h = new Map();
    for (const t of transacciones) {
      if (t.unidad_detectada !== unidad || !t.proveedor_id || !t.proveedor) continue;
      const k = normProveedor(t.proveedor);
      if (!k) continue;
      if (!h.has(k)) h.set(k, new Map());
      h.get(k).set(t.proveedor_id, (h.get(k).get(t.proveedor_id) || 0) + 1);
    }
    return h;
  }, [transacciones, unidad]);''')
rep('''    const prov = proveedorTxt
      ? proveedores.find((pv) => pv.nombre && pv.nombre.trim().toUpperCase() === proveedorTxt.toUpperCase() && pv.unidad === unidad)
      : null;
    if (proveedorTxt && !prov) avisos.push("Proveedor fuera del catálogo: se guarda como texto.");''','''    /* v3.86.0: el proveedor se busca por parecido. f._provId: undefined = automático,
       "" = el usuario lo dejó como texto, id = el que eligió. */
    const sugProv = proveedorTxt ? sugerirProveedoresPegar(proveedorTxt, provsUnidad, historialProv) : [];
    let prov = null;
    if (f._provId) prov = provsUnidad.find((pv) => pv.id === f._provId) || null;
    else if (f._provId === undefined && sugProv.length) {
      const [a1, a2] = sugProv;
      if (a1.score >= 1 || (a1.score >= 0.9 && (!a2 || a2.score <= a1.score - 0.1))) prov = a1.p;
    }
    if (proveedorTxt) {
      if (prov && f._provId === undefined && normProveedor(prov.nombre) !== normProveedor(proveedorTxt))
        avisos.push(`Proveedor propuesto: ${prov.nombre} (${sugProv[0].por}); revísalo.`);
      else if (!prov && f._provId === "") avisos.push("Se guarda como texto, fuera del catálogo.");
      else if (!prov && sugProv.length) avisos.push(`Proveedor fuera del catálogo: hay ${sugProv.length} parecido(s), elige uno.`);
      else if (!prov) avisos.push("Proveedor fuera del catálogo: se guarda como texto.");
    }''')


global body
assert body.count('errores, avisos, prov, coinc,')==3
body=body.replace('errores, avisos, prov, coinc,', 'errores, avisos, prov, sugProv, coinc,')
rep('''                        <span style={{ color: a.avisos.length ? T.amber : T.teal }}>
                          {a.avisos.length ? a.avisos.join(" ") : "Lista"}
                          {a.prov && !a.avisos.length ? " · proveedor del catálogo" : ""}
                        </span>
                      )}''','''                        <span style={{ color: a.avisos.length ? T.amber : T.teal }}>
                          {a.avisos.length ? a.avisos.join(" ") : "Lista"}
                          {a.prov && !a.avisos.length ? " · proveedor del catálogo" : ""}
                        </span>
                      )}
                    {!a.vacia && !a.ignorar && !a.esParcialidad && !a.omitir && a.sugProv?.length > 0
                      && !(a.prov && a.sugProv[0].score >= 1 && a.sugProv[0].p.id === a.prov.id) && (
                      <select value={a.prov?.id || ""} title="Proveedor del catálogo para esta fila"
                        onChange={(e) => { const v = e.target.value; setFilas((fs) => fs.map((x, j) => (j === i ? { ...x, _provId: v } : x))); }}
                        style={{ display: "block", width: "100%", marginTop: 4, fontSize: 11, padding: "2px 4px",
                          border: `1px solid ${a.prov ? T.border : T.amber}`, borderRadius: 4, background: T.panel, color: T.text }}>
                        <option value="">{a.prov ? "Quitar: dejar como texto" : "— Elige proveedor —"}</option>
                        {a.sugProv.map((s2) => (
                          <option key={s2.p.id} value={s2.p.id}>
                            {s2.p.nombre}{s2.p.id_sae ? ` · SAE ${s2.p.id_sae}` : ""} · {Math.round(s2.score * 100)}% ({s2.por})
                          </option>
                        ))}
                        {a.prov && !a.sugProv.some((s2) => s2.p.id === a.prov.id) && <option value={a.prov.id}>{a.prov.nombre}</option>}
                      </select>
                    )}''')
