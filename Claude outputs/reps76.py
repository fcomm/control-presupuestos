rep('''function AdjuntosPanel({ entidad, entidadId, unidad, carpeta, onCambio }) {''','''/* v3.76.0: clasificación automática de un adjunto de transacción o factura, por su contenido
   (XML: CFDI de ingreso o de pago; PDF: texto de la primera página) y, si no alcanza, por el
   nombre. Devuelve { cat, motivo } o { cat: null } cuando no hay certeza: entonces decide el usuario. */
async function clasificarAdjunto(archivo, permitidas) {
  const ok = (cat, motivo) => (permitidas.includes(cat) ? { cat, motivo } : { cat: null, motivo: "" });
  const nombre = String(archivo.name || "");
  const ext = (nombre.match(/\\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
  try {
    if (ext === "xml" || /xml/.test(archivo.type || "")) {
      const txt = (await archivo.slice(0, 200000).text()) || "";
      if (/<(cfdi:)?Comprobante\\b/i.test(txt)) {
        const tipo = (txt.match(/TipoDeComprobante\\s*=\\s*"([A-Z])"/i) || [])[1]?.toUpperCase();
        if (tipo === "P" || /pago20:Pagos|pago10:Pagos/i.test(txt)) return ok("rep", "XML de complemento de pago");
        return ok("xml", "XML de CFDI");
      }
      return { cat: null, motivo: "" };
    }
    if (ext === "pdf" || /pdf/.test(archivo.type || "")) {
      let texto = "";
      try {
        await esperarLibrerias();
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise;
        for (let n = 1; n <= Math.min(2, doc.numPages); n++) {
          const c = await (await doc.getPage(n)).getTextContent();
          texto += " " + c.items.map((i) => i.str).join(" ");
        }
      } catch { /* PDF ilegible o escaneado: se intenta por el nombre */ }
      const t = sinAcentosCP(texto).toUpperCase().replace(/\\s+/g, " ");
      if (t.length > 40) {
        if (/COMPLEMENTO (DE|PARA) (RECEPCION DE )?PAGOS?|RECEPCION DE PAGOS|CFDI DE PAGO|TIPO DE COMPROBANTE:? ?P\\b/.test(t)) return ok("rep", "complemento de pago");
        if (/DETALLE DE PAGO|DETALLE DE OPERACION|SU TRANSFERENCIA HA SIDO|CLAVE DE RASTREO|BANCANET|COMPROBANTE DE (PAGO|TRANSFERENCIA|OPERACION)|NUMERO DE AUTORIZACION|PAGO DE CONTRIBUCIONES/.test(t))
          return ok("comprobante", "comprobante bancario");
        if (/FOLIO FISCAL|COMPROBANTE FISCAL DIGITAL|SELLO DIGITAL DEL (CFDI|SAT)|CADENA ORIGINAL/.test(t)) return ok("factura", "factura (CFDI)");
        if (/COTIZACION|PRESUPUESTO|PROPUESTA ECONOMICA/.test(t)) return ok("cotizacion", "cotización");
        if (/EMISION DE COMPRAS|SOLICITUD DE PAGO A PROVEEDORES|ORDEN DE COMPRA/.test(t)) return ok("soporte", "documento interno (compra / solicitud)");
      }
    }
  } catch { /* sigue por el nombre */ }
  const n = sinAcentosCP(nombre).toUpperCase();
  if (/\\bREP\\b|COMPLEMENTO/.test(n)) return ok("rep", "por el nombre del archivo");
  if (/^CP[ _-]|COMPROBANTE|TRANSFER|SPEI/.test(n)) return ok("comprobante", "por el nombre del archivo");
  if (/COTIZ/.test(n)) return ok("cotizacion", "por el nombre del archivo");
  if (/FACTURA|^FA[ _-]/.test(n) && ext === "pdf") return ok("factura", "por el nombre del archivo");
  return { cat: null, motivo: "" };
}

function AdjuntosPanel({ entidad, entidadId, unidad, carpeta, onCambio }) {''')
rep('''  const catElegida = useRef(null);
  const adjuntarComo = (cat) => { catElegida.current = cat; refArchivo.current?.click(); };''','''  const catElegida = useRef(null);
  /* v3.76.0: un solo botón (o arrastrar y soltar) para uno o varios archivos. La app los
     clasifica; los que no pudo quedan en "Por clasificar" hasta que el usuario elige. */
  const [porClasificar, setPorClasificar] = useState([]);   // [{ id, archivo, cat }]
  const [arrastrando, setArrastrando] = useState(false);
  const [ultimos, setUltimos] = useState([]);               // [{ nombre, cat, motivo }]
  const recibir = async (lista) => {
    const archivos = [...(lista || [])];
    if (!archivos.length) return;
    setSubiendo(true); setError("");
    const listos = [], dudosos = [], hechos = [];
    try {
      for (let i = 0; i < archivos.length; i++) {
        const a = archivos[i];
        if (a.size > 25 * 1048576) { setError(`${a.name} pesa más de 25 MB.`); continue; }
        setProgreso(`Clasificando ${i + 1} de ${archivos.length}: ${a.name}`);
        const r = await clasificarAdjunto(a, categorias.map((c) => c.value));
        if (r.cat) listos.push({ a, ...r }); else dudosos.push({ id: `${Date.now()}-${i}-${a.name}`, archivo: a, cat: "" });
      }
      for (let i = 0; i < listos.length; i++) {
        const x = listos[i];
        setProgreso(`Subiendo ${i + 1} de ${listos.length}: ${x.a.name}`);
        await subirAdjunto({ archivo: x.a, entidad, entidadId, categoria: x.cat, unidad, carpeta });
        hechos.push({ nombre: x.a.name, cat: x.cat, motivo: x.motivo });
      }
      if (dudosos.length) setPorClasificar((p) => [...p, ...dudosos]);
      setUltimos(hechos);
      if (hechos.length) { await cargar(); onCambio?.(); }
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSubiendo(false); setProgreso("");
    }
  };
  const subirPendientes = async () => {
    const listos = porClasificar.filter((x) => x.cat);
    if (!listos.length) return;
    setSubiendo(true); setError("");
    try {
      for (let i = 0; i < listos.length; i++) {
        setProgreso(`Subiendo ${i + 1} de ${listos.length}: ${listos[i].archivo.name}`);
        await subirAdjunto({ archivo: listos[i].archivo, entidad, entidadId, categoria: listos[i].cat, unidad, carpeta });
        setPorClasificar((p) => p.filter((y) => y.id !== listos[i].id));
      }
      await cargar(); onCambio?.();
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSubiendo(false); setProgreso("");
    }
  };''')
rep('''  const subir = async (e) => {
    const archivos = [...(e.target.files || [])];
    e.target.value = "";
    if (!archivos.length) return;
''','''  const subir = async (e) => {
    const archivos = [...(e.target.files || [])];
    e.target.value = "";
    if (!archivos.length) return;
    if (esTransaccion) { await recibir(archivos); return; }
''')
rep('''      <div style={{
        display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap",
        background: T.panelAlt, border: `1px solid ${T.border}`, borderRadius: 8,
        padding: "12px 14px", marginBottom: 14,
      }}>
        {esTransaccion ? (
          /* Un botón por tipo: con una lista previa, lo que no se cambiaba se
             subía con la categoría que estuviera puesta y quedaba mal
             clasificado sin que nadie lo notara. */
          categorias.map((c) => (
            <Button key={c.value} type="button" variant="ghost" disabled={subiendo}
              onClick={() => adjuntarComo(c.value)}>
              + {c.boton}
            </Button>
          ))
        ) : (<>''','''      <div
        onDragOver={esTransaccion ? (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); setArrastrando(true); } } : undefined}
        onDragLeave={esTransaccion ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setArrastrando(false); } : undefined}
        onDrop={esTransaccion ? (e) => { e.preventDefault(); setArrastrando(false); if (!subiendo) recibir(e.dataTransfer.files); } : undefined}
        style={{
        display: "flex", gap: 10, alignItems: esTransaccion ? "center" : "flex-end", flexWrap: "wrap",
        background: arrastrando ? `${T.accent}14` : T.panelAlt,
        border: esTransaccion ? `1.5px dashed ${arrastrando ? T.accent : T.border}` : `1px solid ${T.border}`, borderRadius: 8,
        padding: esTransaccion ? "16px 14px" : "12px 14px", marginBottom: 14,
      }}>
        {esTransaccion ? (<>
          {/* v3.76.0: un solo botón; la app clasifica cada archivo (Factura PDF/XML, Cotización,
              Comprobante, Complemento, Soporte) y pregunta solo lo que no pudo decidir. */}
          <Button type="button" onClick={() => refArchivo.current?.click()} disabled={subiendo}>
            {subiendo ? "Procesando…" : "+ Adjuntar archivos"}
          </Button>
          <span style={{ fontSize: 12, color: T.textDim }}>
            …o arrástralos aquí. La app los clasifica sola; lo que no reconozca te pregunta.
          </span>
        </>) : (<>''')
rep('''      {progreso && <div style={{ fontSize: 12, color: T.textDim, marginBottom: 10 }}>{progreso}</div>}

      {filas === null ? (
        <div style={{ fontSize: 12.5, color: T.textFaint }}>Cargando…</div>
      ) : !filas.length ? (
        <EmptyState title="Sin adjuntos" body={entidad === "factura"''','''      {progreso && <div style={{ fontSize: 12, color: T.textDim, marginBottom: 10 }}>{progreso}</div>}
      {esTransaccion && ultimos.length > 0 && !subiendo && (
        <div style={{ fontSize: 12, color: T.textDim, marginBottom: 10, lineHeight: 1.6 }}>
          {ultimos.map((u) => (
            <div key={u.nombre}>✓ <b>{u.nombre}</b> → {etiquetaCategoria(u.cat, entidad)} <span style={{ color: T.textFaint }}>({u.motivo})</span></div>
          ))}
          <span style={{ color: T.textFaint }}>Si alguno quedó mal, cámbialo en su lista de abajo.</span>
        </div>
      )}
      {esTransaccion && porClasificar.length > 0 && (
        <div style={{ border: `1px solid ${T.amber}`, borderRadius: 8, padding: "10px 12px", marginBottom: 14 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: T.amberDim, marginBottom: 6 }}>
            Por clasificar: no pude saber qué {porClasificar.length === 1 ? "es este archivo" : "son estos archivos"}. Elige el tipo y súbelos.
          </div>
          {porClasificar.map((x) => (
            <div key={x.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "4px 0" }}>
              <span style={{ flex: 1, fontSize: 12.5, wordBreak: "break-word" }}>{x.archivo.name} <span style={{ color: T.textFaint }}>· {pesoLegible(x.archivo.size)}</span></span>
              <Select value={x.cat} onChange={(e) => setPorClasificar((p) => p.map((y) => (y.id === x.id ? { ...y, cat: e.target.value } : y)))}
                style={{ width: 200, fontSize: 12 }}>
                <option value="">— Elige el tipo —</option>
                {categorias.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
              <Button type="button" variant="ghost" onClick={() => setPorClasificar((p) => p.filter((y) => y.id !== x.id))} style={{ padding: "4px 10px" }}>Descartar</Button>
            </div>
          ))}
          <div style={{ marginTop: 8 }}>
            <Button type="button" onClick={subirPendientes} disabled={subiendo || !porClasificar.some((x) => x.cat)}>
              Subir {porClasificar.filter((x) => x.cat).length || ""} clasificado(s)
            </Button>
          </div>
        </div>
      )}

      {filas === null ? (
        <div style={{ fontSize: 12.5, color: T.textFaint }}>Cargando…</div>
      ) : !filas.length ? (
        <EmptyState title="Sin adjuntos" body={entidad === "factura"''')
