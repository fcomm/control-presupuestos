rep('''function cuentaAutomatica(cuentas, proveedorId, moneda) {
  if (!proveedorId) return "";
  const todas = cuentas.filter((c) => c.proveedor_id === proveedorId);
  if (todas.length === 1) return todas[0].id;
  const enMoneda = todas.filter((c) => mismaMoneda(c.divisa || "MXP", moneda || "MXP"));
  return enMoneda.length === 1 ? enMoneda[0].id : "";
}''','''/* v3.116.0: reglas por cuenta ("Usar para": categorías). Con categoría, primero la cuenta cuya regla
   la incluye; si no hay, las cuentas sin regla. Ej.: Lepacaba …5174 Combustible, …5277 Mantenimiento. */
const normCat = (s) => String(s || "").trim().toUpperCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");
const reglaDeCuenta = (c) => (Array.isArray(c?.usar_para) ? c.usar_para.filter(Boolean) : []);
const cuentaAplicaA = (c, categoria) => { const r = reglaDeCuenta(c); return !r.length || !categoria || r.some((x) => normCat(x) === normCat(categoria)); };
function cuentaAutomatica(cuentas, proveedorId, moneda, categoria) {
  if (!proveedorId) return "";
  const todas = cuentas.filter((c) => c.proveedor_id === proveedorId);
  const enMoneda = todas.filter((c) => mismaMoneda(c.divisa || "MXP", moneda || "MXP"));
  if (categoria) {
    const porRegla = enMoneda.filter((c) => reglaDeCuenta(c).some((x) => normCat(x) === normCat(categoria)));
    if (porRegla.length === 1) return porRegla[0].id;
    if (porRegla.length > 1) return "";
  }
  const libres = todas.some((c) => reglaDeCuenta(c).length) ? enMoneda.filter((c) => !reglaDeCuenta(c).length) : null;
  if (libres) return libres.length === 1 ? libres[0].id : "";
  if (todas.length === 1) return todas[0].id;
  return enMoneda.length === 1 ? enMoneda[0].id : "";
}
/* Si la cuenta elegida no corresponde a la categoría según la regla, la que sí. */
function cuentaFueraDeRegla(cuentas, t) {
  const c = t.cuenta_id ? cuentas.find((x) => x.id === t.cuenta_id) : null;
  const sugerida = cuentaAutomatica(cuentas, t.proveedor_id, t.moneda, t.categoria);
  if (c && cuentaAplicaA(c, t.categoria)) return null;
  if (!c && !sugerida) return null;
  if (!c && !cuentas.some((x) => x.proveedor_id === t.proveedor_id && reglaDeCuenta(x).length)) return null;
  return { actual: c, sugerida: sugerida ? cuentas.find((x) => x.id === sugerida) : null };
}
function UsarParaCuenta({ cuenta, cuentasApi }) {
  return (
    <span onClick={(e) => e.stopPropagation()} style={{ display: "inline-block", minWidth: 150 }}>
      <MultiSelect opciones={CATEGORIAS_TODAS} seleccionados={reglaDeCuenta(cuenta)} todosLabel="Cualquier categoría" unidadLabel=" categorías"
        onChange={(v) => cuentasApi.update(cuenta.id, { usar_para: v }).catch((e) => alert("No se pudo guardar: " + (e.message || e)))} />
    </span>
  );
}
function AlertaCuentaRegla({ transacciones, cuentas, transaccionesApi, onAbrir }) {
  const [trabajando, setTrabajando] = useState(false);
  const filas = transacciones.filter((t) => t.status !== "Pagado" && t.proveedor_id && !t.es_padre)
    .map((t) => ({ t, r: cuentaFueraDeRegla(cuentas, t) })).filter((x) => x.r);
  if (!filas.length) return null;
  const txt = (c) => (c ? `${c.banco || ""} …${String(c.clabe || c.numero_cuenta || "").slice(-4)}` : "sin cuenta");
  const corregir = async (lista) => {
    setTrabajando(true);
    for (const { t, r } of lista) if (r.sugerida) { try { await transaccionesApi.update(t.id, { cuenta_id: r.sugerida.id }); } catch (e) { alert(`${t.folio_transaccion || ""}: ${e.message || e}`); } }
    setTrabajando(false);
  };
  const corregibles = filas.filter((x) => x.r.sugerida);
  return (
    <Panel title={`Cuenta bancaria fuera de la regla del proveedor · ${filas.length}`}
      subtitle="La cuenta elegida no es la que el proveedor usa para esa categoría (Catálogo › cuenta › Usar para). Solo transacciones sin pagar.">
      {corregibles.length > 0 && <div style={{ marginBottom: 10 }}><Button onClick={() => corregir(corregibles)} disabled={trabajando}>{trabajando ? "Corrigiendo…" : `Corregir ${corregibles.length}`}</Button></div>}
      <table style={tableStyle}><thead><tr>{["ID", "Día", "Proveedor", "Categoría", "Cuenta actual", "Según la regla", ""].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr></thead>
        <tbody>{filas.map(({ t, r }) => (
          <tr key={t.id}>
            <td style={{ ...tdStyle, color: T.accent, fontWeight: 600, cursor: "pointer" }} onClick={() => onAbrir?.(t)}>{t.folio_transaccion || "(borrador)"}</td>
            <td style={tdStyle}>{t.dia || "—"}</td><td style={tdStyle}>{t.proveedor}</td><td style={tdStyle}>{t.categoria || "—"}</td>
            <td style={{ ...tdStyle, color: T.red }}>{txt(r.actual)}</td>
            <td style={{ ...tdStyle, color: T.teal }}>{r.sugerida ? txt(r.sugerida) : "— (ninguna cuenta tiene esa categoría)"}</td>
            <td style={tdStyle}>{r.sugerida && <Button variant="ghost" style={{ padding: "3px 10px" }} disabled={trabajando} onClick={() => corregir([{ t, r }])}>Corregir</Button>}</td>
          </tr>))}</tbody></table>
    </Panel>
  );
}''')
# form auto-select with categoria (two places)
rep('''  useEffect(() => {
    if (!form.proveedor_id || form.cuenta_id) return;
    const id = cuentaAutomatica(cuentasApi.rows, form.proveedor_id, form.moneda);
    if (id) setForm((f) => (f.proveedor_id === form.proveedor_id && !f.cuenta_id ? { ...f, cuenta_id: id } : f));
  }, [form.proveedor_id, form.moneda, cuentasDelProveedorSeleccionado.length]);

  const submit = async (e) => {''','''  useEffect(() => {
    if (!form.proveedor_id) return;
    const actual = form.cuenta_id ? cuentasApi.rows.find((c) => c.id === form.cuenta_id) : null;
    if (actual && cuentaAplicaA(actual, form.categoria)) return;
    const id = cuentaAutomatica(cuentasApi.rows, form.proveedor_id, form.moneda, form.categoria);
    if (id && id !== form.cuenta_id && form.status !== "Pagado") setForm((f) => (f.proveedor_id === form.proveedor_id ? { ...f, cuenta_id: id } : f));
  }, [form.proveedor_id, form.moneda, form.categoria, cuentasDelProveedorSeleccionado.length]);

  const submit = async (e) => {''')
rep('''  useEffect(() => {
    if (!form.proveedor_id || form.cuenta_id) return;
    const id = cuentaAutomatica(cuentasApi.rows, form.proveedor_id, form.moneda);
    if (id) setForm((f) => (f.proveedor_id === form.proveedor_id && !f.cuenta_id ? { ...f, cuenta_id: id } : f));
  }, [form.proveedor_id, form.moneda, cuentasDelProveedorSeleccionado.length]);
  const transUnidad''','''  /* v3.116.0: también por la regla de la cuenta según la categoría; si la elegida no le corresponde
     y hay una que sí, se cambia (solo sin pagar). */
  useEffect(() => {
    if (!form.proveedor_id) return;
    const actual = form.cuenta_id ? cuentasApi.rows.find((c) => c.id === form.cuenta_id) : null;
    if (actual && cuentaAplicaA(actual, form.categoria)) return;
    const id = cuentaAutomatica(cuentasApi.rows, form.proveedor_id, form.moneda, form.categoria);
    if (id && id !== form.cuenta_id && form.status !== "Pagado") setForm((f) => (f.proveedor_id === form.proveedor_id ? { ...f, cuenta_id: id } : f));
  }, [form.proveedor_id, form.moneda, form.categoria, cuentasDelProveedorSeleccionado.length]);
  const transUnidad''')
# warning under select in main form
rep('''                  <CuentasProveedorTip cuentas={cuentasDelProveedorSeleccionado} seleccionadaId={form.cuenta_id} />
                </div>
              </Field>
              <Field label="Proveedor / razón social (texto)" style={{ gridColumn: "span 2" }}>''','''                  <CuentasProveedorTip cuentas={cuentasDelProveedorSeleccionado} seleccionadaId={form.cuenta_id} />
                </div>
                {(() => { const c = cuentasDelProveedorSeleccionado.find((x) => x.id === form.cuenta_id);
                  return c && !cuentaAplicaA(c, form.categoria)
                    ? <div style={{ fontSize: 11.5, color: T.amber, marginTop: 4 }}>⚠ Esta cuenta es para {reglaDeCuenta(c).join(", ")}; la categoría es {form.categoria}.</div> : null; })()}
              </Field>
              <Field label="Proveedor / razón social (texto)" style={{ gridColumn: "span 2" }}>''')
# column warning
rep('''              <span style={{ display: "block", ...mono, color: T.textDim }}>{num}{c.divisa && c.divisa !== "MXN" && c.divisa !== "MXP" ? ` · ${c.divisa}` : ""}</span>
            </span>''','''              <span style={{ display: "block", ...mono, color: T.textDim }}>{num}{c.divisa && c.divisa !== "MXN" && c.divisa !== "MXP" ? ` · ${c.divisa}` : ""}</span>
              {!cuentaAplicaA(c, t.categoria) && <span style={{ display: "block", fontSize: 10.5, color: T.amber }} title={`La cuenta es para: ${reglaDeCuenta(c).join(", ")}`}>⚠ no es de {t.categoria}</span>}
            </span>''')
# alertas
rep('''          <AlertaAnticiposDashboard unidad={unidad} transacciones={transacciones} onAbrir={startEdit} />
        </div>''','''          <AlertaAnticiposDashboard unidad={unidad} transacciones={transacciones} onAbrir={startEdit} />
          <AlertaCuentaRegla transacciones={transUnidad.filter((t) => !estaCancelada(t))} cuentas={cuentasApi.rows} transaccionesApi={transaccionesApi} onAbrir={startEdit} />
        </div>''')
# catálogo: columna Usar para (dos tablas)
rep('''                        <tr>{["Banco","CLABE","No. Cuenta","Divisa",""].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr>''','''                        <tr>{["Banco","CLABE","No. Cuenta","Divisa","Usar para",""].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr>''')
rep('''                            <td style={tdStyle}><Pill>{c.divisa || "MXP"}</Pill></td>
                            <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>''','''                            <td style={tdStyle}><Pill>{c.divisa || "MXP"}</Pill></td>
                            <td style={tdStyle}><UsarParaCuenta cuenta={c} cuentasApi={cuentasApi} /></td>
                            <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>''')
rep('''                    <tr>{["Banco","Sucursal","SWIFT","CLABE","No. Cuenta","Divisa",""].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr>''','''                    <tr>{["Banco","Sucursal","SWIFT","CLABE","No. Cuenta","Divisa","Usar para",""].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr>''')
rep('''                        <td style={tdStyle}><Pill>{c.divisa || "MXP"}</Pill></td>
                        <td style={tdStyle}><Button variant="danger" onClick={() => eliminarCuenta(c.id)}>Eliminar</Button></td>''','''                        <td style={tdStyle}><Pill>{c.divisa || "MXP"}</Pill></td>
                        <td style={tdStyle}><UsarParaCuenta cuenta={c} cuentasApi={cuentasApi} /></td>
                        <td style={tdStyle}><Button variant="danger" onClick={() => eliminarCuenta(c.id)}>Eliminar</Button></td>''')
