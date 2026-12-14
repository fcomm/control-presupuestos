/* ======================================================================
   v3.87.0 — Completar borradores: propone proveedor, zona, proyecto y
   partida para los borradores a los que les falta, a partir del historial
   de transacciones registradas de la compañía (mismo solicitante, mismo
   proveedor, misma área) y de las partidas del mes. Las propuestas seguras
   vienen marcadas; nada se guarda hasta presionar Aplicar.
   ====================================================================== */
const CAMPOS_COMPLETAR = [
  { key: "proveedor", label: "Proveedor" },
  { key: "zona", label: "Zona" },
  { key: "proyecto", label: "Proyecto" },
  { key: "partida", label: "Partida" },
];
const normTxt = (s) => String(s || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const palabrasClave = (s) => new Set(normTxt(s).split(" ").filter((w) => w.length >= 4));
const mesDeTx = (t) => {
  const f = String(t.dia || t.created_at || "").slice(0, 10);
  return /^\d{4}-\d{2}/.test(f) ? { anio: Number(f.slice(0, 4)), mes: MESES[Number(f.slice(5, 7)) - 1] } : null;
};

/* Distribución "llave → valor → veces" para una columna del historial. */
function contarPor(hist, llave, campo) {
  const m = new Map();
  for (const t of hist) {
    const k = llave(t), v = String(t[campo] || "").trim();
    if (!k || !v) continue;
    if (!m.has(k)) m.set(k, new Map());
    m.get(k).set(v, (m.get(k).get(v) || 0) + 1);
  }
  return m;
}
/* Combina las pistas (solicitante, proveedor, área) en una lista de valores con su confianza. */
function votar(fuentes) {
  const tot = new Map(), por = new Map();
  let pesoTotal = 0;
  for (const { dist, peso, nombre } of fuentes) {
    if (!dist || !dist.size) continue;
    const n = [...dist.values()].reduce((s, x) => s + x, 0);
    pesoTotal += peso;
    for (const [v, c] of dist) {
      tot.set(v, (tot.get(v) || 0) + peso * c / n);
      if (!por.has(v)) por.set(v, []);
      por.get(v).push(`${nombre} ${c}/${n}`);
    }
  }
  if (!pesoTotal) return [];
  return [...tot].map(([valor, s]) => ({ valor, score: s / pesoTotal, por: por.get(valor).join(", ") }))
    .sort((a, b) => b.score - a.score).slice(0, 4);
}

function CompletarBorradoresPanel({ unidad, partidas = [], proveedores = [], cuentas = [], transacciones = [], transaccionesApi }) {
  const [sel, setSel] = useState({});           // `${id}|${campo}` -> { valor, marcado }
  const [aplicando, setAplicando] = useState("");
  const [aviso, setAviso] = useState(null);
  const [soloCon, setSoloCon] = useState(true);
  const [buscar, setBuscar] = useState("");

  const borradores = useMemo(() => transacciones.filter((t) => t.unidad_detectada === unidad && pendienteDeRegistro(t)
    && !t.cancelada_en && !t.transaccion_padre_id
    && (!t.proveedor_id || !String(t.zona || "").trim() || !String(t.proyecto || "").trim() || !t.partida_id)), [transacciones, unidad]);

  const hist = useMemo(() => transacciones.filter((t) => t.unidad_detectada === unidad && !pendienteDeRegistro(t) && !t.cancelada_en), [transacciones, unidad]);
  const provsUnidad = useMemo(() => proveedores.filter((p) => p.unidad === unidad && p.nombre), [proveedores, unidad]);
  const provPorId = useMemo(() => new Map(provsUnidad.map((p) => [p.id, p])), [provsUnidad]);
  const partidaPorId = useMemo(() => new Map(partidas.map((p) => [p.id, p])), [partidas]);

  const pistas = useMemo(() => {
    const sol = (t) => normTxt(t.solicitante), area = (t) => normTxt(t.area), prov = (t) => t.proveedor_id || "";
    const historialProv = new Map();
    for (const t of hist) {
      if (!t.proveedor_id || !t.proveedor) continue;
      const k = normProveedor(t.proveedor);
      if (!historialProv.has(k)) historialProv.set(k, new Map());
      historialProv.get(k).set(t.proveedor_id, (historialProv.get(k).get(t.proveedor_id) || 0) + 1);
    }
    // Lo que el proveedor suele llevar en su partida (concepto/categoría), para ubicar la del mes.
    const partidaHabitual = new Map();
    for (const t of hist) {
      const p = t.partida_id && partidaPorId.get(t.partida_id);
      if (!p || !t.proveedor_id) continue;
      if (!partidaHabitual.has(t.proveedor_id)) partidaHabitual.set(t.proveedor_id, new Map());
      const k = normTxt(p.concepto || p.categoria);
      partidaHabitual.get(t.proveedor_id).set(k, (partidaHabitual.get(t.proveedor_id).get(k) || 0) + 1);
    }
    return {
      sol, area, prov, historialProv, partidaHabitual,
      zona: { sol: contarPor(hist, sol, "zona"), prov: contarPor(hist, prov, "zona"), area: contarPor(hist, area, "zona") },
      proyecto: { sol: contarPor(hist, sol, "proyecto"), prov: contarPor(hist, prov, "proyecto"), area: contarPor(hist, area, "proyecto") },
    };
  }, [hist, partidaPorId]);

  /* Propuestas por borrador y campo: [{ valor, etiqueta, score, por }] */
  const propuestas = useMemo(() => {
    const out = new Map();
    for (const t of borradores) {
      const r = {};
      // Proveedor
      let provId = t.proveedor_id || "";
      if (!t.proveedor_id && String(t.proveedor || "").trim()) {
        r.proveedor = sugerirProveedoresPegar(t.proveedor, provsUnidad, pistas.historialProv)
          .map((s) => ({ valor: s.p.id, etiqueta: `${s.p.nombre}${s.p.id_sae ? ` · SAE ${s.p.id_sae}` : ""}`, score: s.score, por: s.por }));
        if (r.proveedor[0]?.score >= 0.9) provId = r.proveedor[0].valor;
      }
      const fuentes = (campo) => [
        { dist: pistas[campo].sol.get(pistas.sol(t)), peso: 3, nombre: "solicitante" },
        { dist: provId ? pistas[campo].prov.get(provId) : null, peso: 3, nombre: "proveedor" },
        { dist: pistas[campo].area.get(pistas.area(t)), peso: 2, nombre: "área" },
      ];
      let zona = String(t.zona || "").trim(), proyecto = String(t.proyecto || "").trim();
      if (!zona) { r.zona = votar(fuentes("zona")).map((x) => ({ ...x, etiqueta: x.valor })); zona = r.zona[0]?.valor || ""; }
      if (!proyecto) { r.proyecto = votar(fuentes("proyecto")).map((x) => ({ ...x, etiqueta: x.valor })); proyecto = r.proyecto[0]?.valor || ""; }
      // Partida: del mes y moneda del borrador
      if (!t.partida_id) {
        const m = mesDeTx(t);
        const candidatas = m ? partidas.filter((p) => p.unidad === unidad && Number(p.anio) === m.anio && p.mes === m.mes && mismaMoneda(p.moneda, t.moneda)) : [];
        const habit = provId ? pistas.partidaHabitual.get(provId) : null;
        const totHabit = habit ? [...habit.values()].reduce((s, x) => s + x, 0) : 0;
        const pc = palabrasClave(t.concepto_detallado);
        r.partida = candidatas.map((p) => {
          let s = 0; const por = [];
          if (proyecto && normTxt(p.proyecto) === normTxt(proyecto)) { s += 2; por.push("proyecto"); }
          if (zona && normTxt(p.zona) === normTxt(zona)) { s += 2; por.push("zona"); }
          if (t.categoria && normTxt(p.categoria) === normTxt(t.categoria)) { s += 2; por.push("categoría"); }
          const h = habit?.get(normTxt(p.concepto || p.categoria)) || 0;
          if (h) { s += 3 * h / totHabit + 1; por.push(`el proveedor la usa ${h}/${totHabit}`); }
          const comunes = [...palabrasClave(`${p.concepto} ${p.categoria}`)].filter((w) => pc.has(w)).length;
          if (comunes) { s += Math.min(comunes, 3) * 0.7; por.push("concepto"); }
          return { valor: p.id, etiqueta: `${p.folio || ""} ${p.concepto || p.categoria || ""}`.trim(), score: Math.min(s / 8, 1), por: por.join(", ") };
        }).filter((x) => x.score > 0.15).sort((a, b) => b.score - a.score).slice(0, 5);
        if (!r.partida.length && candidatas.length) r.partida = null;   // hay partidas pero ninguna parecida
      }
      out.set(t.id, r);
    }
    return out;
  }, [borradores, provsUnidad, pistas, partidas, unidad]);

  // Las seguras vienen marcadas.
  const seguraEn = (campo, lista) => {
    if (!lista?.length) return false;
    const [a, b] = lista;
    const umbral = campo === "proveedor" ? 0.9 : campo === "partida" ? 0.55 : 0.8;
    return a.score >= umbral && (!b || a.score - b.score >= 0.15);
  };
  useEffect(() => {
    setSel((prev) => {
      const n = { ...prev };
      for (const [id, r] of propuestas) {
        for (const { key } of CAMPOS_COMPLETAR) {
          const k = `${id}|${key}`;
          if (n[k] || !r[key]?.length) continue;
          n[k] = { valor: r[key][0].valor, marcado: seguraEn(key, r[key]) };
        }
      }
      return n;
    });
  }, [propuestas]);

  const q = normTxt(buscar);
  const visibles = borradores.filter((t) => {
    const r = propuestas.get(t.id) || {};
    if (soloCon && !CAMPOS_COMPLETAR.some(({ key }) => r[key]?.length)) return false;
    if (q && !normTxt(`${t.proveedor} ${t.concepto_detallado} ${t.solicitante} ${t.area} ${t.folio_transaccion}`).includes(q)) return false;
    return true;
  }).sort((a, b) => String(a.dia || "").localeCompare(String(b.dia || "")) || String(a.proveedor || "").localeCompare(String(b.proveedor || "")));

  const marcados = [];
  for (const t of visibles) for (const { key } of CAMPOS_COMPLETAR) {
    const s = sel[`${t.id}|${key}`];
    if (s?.marcado && s.valor) marcados.push({ t, key, valor: s.valor });
  }
  const porTx = new Map();
  for (const m of marcados) { if (!porTx.has(m.t.id)) porTx.set(m.t.id, { t: m.t, campos: {} }); porTx.get(m.t.id).campos[m.key] = m.valor; }

  const aplicar = async () => {
    if (!porTx.size) return;
    if (!window.confirm(`Se completarán ${marcados.length} campo(s) en ${porTx.size} borrador(es). ¿Continuar?`)) return;
    setAviso(null);
    let ok = 0; const fallas = [];
    let k = 0;
    for (const { t, campos } of porTx.values()) {
      setAplicando(`Aplicando ${++k} de ${porTx.size}…`);
      const patch = {};
      if (campos.proveedor) {
        const p = provPorId.get(campos.proveedor);
        if (p) {
          patch.proveedor_id = p.id; patch.proveedor = p.nombre;
          if (!t.cuenta_id) {
            const ctas = cuentas.filter((c) => c.proveedor_id === p.id && mismaMoneda(c.divisa || "MXP", t.moneda));
            if (ctas.length === 1) patch.cuenta_id = ctas[0].id;
          }
        }
      }
      if (campos.zona) patch.zona = campos.zona;
      if (campos.proyecto) patch.proyecto = campos.proyecto;
      if (campos.partida) patch.partida_id = campos.partida;
      try { await transaccionesApi.update(t.id, patch); ok++; }
      catch (e) { fallas.push(`${t.proveedor || t.concepto_detallado || t.id}: ${e.message || e}`); }
    }
    setAplicando("");
    setSel((prev) => { const n = { ...prev }; for (const m of marcados) delete n[`${m.t.id}|${m.key}`]; return n; });
    setAviso({ tono: fallas.length ? "red" : "teal", texto: `Listo: ${ok} borrador(es) actualizados.` + (fallas.length ? ` ${fallas.length} con error: ${fallas.slice(0, 3).join("; ")}` : "") });
  };

  const marcarTodasSeguras = (valor) => setSel((prev) => {
    const n = { ...prev };
    for (const t of visibles) for (const { key } of CAMPOS_COMPLETAR) {
      const r = propuestas.get(t.id)?.[key];
      const k = `${t.id}|${key}`;
      if (n[k] && (valor === false || seguraEn(key, r))) n[k] = { ...n[k], marcado: valor };
    }
    return n;
  });

  const celda = (t, key) => {
    const actual = key === "proveedor" ? (t.proveedor_id ? provPorId.get(t.proveedor_id)?.nombre || t.proveedor : null)
      : key === "partida" ? (t.partida_id ? (partidaPorId.get(t.partida_id)?.folio || "asignada") : null)
      : (String(t[key] || "").trim() || null);
    if (actual) return <span style={{ color: T.textFaint, fontSize: 11.5 }}>{actual}</span>;
    const lista = propuestas.get(t.id)?.[key];
    if (lista === null) return <span style={{ color: T.textFaint, fontSize: 11 }}>Ninguna partida parecida en el mes</span>;
    if (!lista?.length) return <span style={{ color: T.textFaint, fontSize: 11 }}>Sin pistas</span>;
    const k = `${t.id}|${key}`;
    const s = sel[k] || { valor: lista[0].valor, marcado: false };
    const elegido = lista.find((x) => x.valor === s.valor) || lista[0];
    const segura = seguraEn(key, lista);
    return (
      <div style={{ display: "flex", gap: 5, alignItems: "flex-start" }}>
        <input type="checkbox" checked={!!s.marcado} style={{ marginTop: 4 }}
          onChange={(e) => setSel((p) => ({ ...p, [k]: { ...s, marcado: e.target.checked } }))} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <select value={s.valor} title={`Por: ${elegido.por}`}
            onChange={(e) => setSel((p) => ({ ...p, [k]: { valor: e.target.value, marcado: true } }))}
            style={{ width: "100%", fontSize: 11.5, padding: "2px 4px", borderRadius: 4, background: T.panel, color: T.text,
              border: `1px solid ${segura ? T.teal : T.amber}` }}>
            {lista.map((x) => <option key={x.valor} value={x.valor}>{x.etiqueta} · {Math.round(x.score * 100)}%</option>)}
          </select>
          <div style={{ fontSize: 10.5, color: T.textFaint, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={elegido.por}>
            {segura ? "segura · " : ""}{elegido.por}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Panel title="Completar borradores"
      subtitle="Propone proveedor, zona, proyecto y partida para los borradores a los que les falta, según lo que se ha registrado antes con el mismo solicitante, proveedor y área, y las partidas del mes. Las seguras vienen marcadas (borde verde); revisa y presiona Aplicar.">
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <TextInput value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar proveedor, concepto, solicitante…" style={{ width: 280 }} />
        <label style={{ fontSize: 12.5, display: "flex", gap: 5, alignItems: "center" }}>
          <input type="checkbox" checked={soloCon} onChange={(e) => setSoloCon(e.target.checked)} /> Solo con propuestas
        </label>
        <Button variant="ghost" onClick={() => marcarTodasSeguras(true)}>Marcar seguras</Button>
        <Button variant="ghost" onClick={() => marcarTodasSeguras(false)}>Desmarcar todo</Button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12.5, color: T.textDim }}>{visibles.length} de {borradores.length} borrador(es) incompletos · {marcados.length} campo(s) marcados</span>
        <Button disabled={!marcados.length || !!aplicando} onClick={aplicar}>{aplicando || `Aplicar ${marcados.length || ""}`}</Button>
      </div>
      {aviso && <div style={{ fontSize: 12.5, marginBottom: 8, color: aviso.tono === "red" ? T.red : T.green }}>{aviso.texto}</div>}
      {!borradores.length ? <EmptyState title="Sin borradores incompletos" subtitle={`Todos los borradores de ${unidad} tienen proveedor, zona, proyecto y partida.`} /> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ ...tableStyle, minWidth: 1250 }}>
            <thead>
              <tr>
                <th style={thStyle}>Día</th>
                <th style={thStyle}>Solicitante / área</th>
                <th style={thStyle}>Proveedor (texto) · concepto</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Importe</th>
                {CAMPOS_COMPLETAR.map((c) => <th key={c.key} style={{ ...thStyle, minWidth: 190 }}>{c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {visibles.map((t) => (
                <tr key={t.id}>
                  <td style={{ ...tdStyle, whiteSpace: "nowrap", fontSize: 12 }}>{t.dia ? fmtFecha(t.dia) : "—"}</td>
                  <td style={{ ...tdStyle, fontSize: 12 }}>{t.solicitante || "—"}<div style={{ color: T.textFaint, fontSize: 11 }}>{t.area || ""}</div></td>
                  <td style={{ ...tdStyle, fontSize: 12, maxWidth: 280 }}>
                    <b>{t.proveedor || "—"}</b>
                    <div style={{ color: T.textDim, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={t.concepto_detallado}>{t.concepto_detallado}</div>
                  </td>
                  <td style={{ ...tdStyle, textAlign: "right", fontFamily: T.fontMono, fontSize: 12, whiteSpace: "nowrap" }}>{money(t.importe, t.moneda)}</td>
                  {CAMPOS_COMPLETAR.map((c) => <td key={c.key} style={{ ...tdStyle, verticalAlign: "top" }}>{celda(t, c.key)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

