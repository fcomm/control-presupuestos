# quitar la regla fija de ANTICIPO del formulario (ahora la aplican las reglas)
rep('''          <TextInput value={form.folio_compra_sae || ""} onChange={(e) => setForm(conFacturaAnticipo({ ...form, folio_compra_sae: e.target.value }))} />''','''          <TextInput value={form.folio_compra_sae || ""} onChange={(e) => setForm({ ...form, folio_compra_sae: e.target.value })} />''')
rep('''                  onChange={(e) => setForm(conFacturaAnticipo({ ...form, folio_compra_sae: e.target.value }))} />''','''                  onChange={(e) => setForm({ ...form, folio_compra_sae: e.target.value })} />''')
rep('''/* v3.141.0: regla — si el folio de compra SAE es ANTICIPO y no hay folio de factura, la factura es NA.
   La base la aplica también (trigger tx_anticipo_factura_na), así cubre importaciones y otras capturas. */
const conFacturaAnticipo = (f) => (String(f.folio_compra_sae || "").trim().toUpperCase() === "ANTICIPO" && !String(f.folio_factura || "").trim()
  ? { ...f, folio_factura: "NA" } : f);''','''/* v3.142.0: REGLAS DE TRANSACCIONES (Catálogo › Configuración › Reglas).
   "Si [campo] [condición] [valor] → poner [campo] = [valor]". Las aplica la base (trigger
   tx_aplicar_reglas) en cada alta o cambio, venga de donde venga; el formulario las aplica
   además al momento, para que se vea. Solo administradores las crean o cambian. */
const CAMPOS_REGLA = [
  { value: "folio_compra_sae", label: "Folio Compra SAE" }, { value: "folio_factura", label: "Folio Factura" },
  { value: "forma_pago", label: "Forma de pago" }, { value: "metodo_pago", label: "Método de pago" },
  { value: "categoria", label: "Categoría" }, { value: "tipo_pago", label: "Tipo de pago" },
  { value: "zona", label: "Zona" }, { value: "area", label: "Área" }, { value: "proyecto", label: "Proyecto" },
  { value: "moneda", label: "Moneda" }, { value: "referencia_pago", label: "Referencia de pago" },
  { value: "proveedor", label: "Proveedor", soloCondicion: true },
];
const OPERADORES_REGLA = [
  { value: "igual", label: "es igual a" }, { value: "empieza", label: "empieza con" },
  { value: "contiene", label: "contiene" }, { value: "vacio", label: "está vacío" },
];
const etiquetaCampoRegla = (k) => CAMPOS_REGLA.find((c) => c.value === k)?.label || k;
const normRegla = (v) => String(v ?? "").trim().toUpperCase();
function cumpleRegla(r, valor) {
  const v = normRegla(valor), x = normRegla(r.valor_si);
  return r.operador === "igual" ? v === x : r.operador === "empieza" ? v.startsWith(x)
    : r.operador === "contiene" ? v.includes(x) : r.operador === "vacio" ? v === "" : false;
}
/* Aplica al formulario las reglas cuyo campo de condición (o el que llenan) cambió respecto
   al estado anterior. Devuelve el mismo objeto si no hay cambios. */
function aplicarReglasForm(form, prev, reglas, unidad) {
  let f = form;
  for (const r of reglas) {
    if (!r.activa || (r.unidad && r.unidad !== unidad)) continue;
    if (prev && f[r.campo_si] === prev[r.campo_si] && f[r.campo_poner] === prev[r.campo_poner]) continue;
    if (!cumpleRegla(r, f[r.campo_si])) continue;
    if (r.modo === "si_vacio" && String(f[r.campo_poner] ?? "").trim()) continue;
    if (String(f[r.campo_poner] ?? "") === String(r.valor_poner ?? "")) continue;
    f = { ...f, [r.campo_poner]: r.valor_poner ?? "" };
  }
  return f;
}
function useReglasTransaccion() {
  const [reglas, setReglas] = useState([]);
  useEffect(() => {
    let vivo = true;
    supabase.from("reglas_transacciones").select("*").eq("activa", true).order("orden").order("created_at")
      .then(({ data }) => { if (vivo) setReglas(data || []); });
    return () => { vivo = false; };
  }, []);
  return reglas;
}

const reglaVacia = (unidad) => ({ unidad, activa: true, orden: 10, campo_si: "folio_compra_sae", operador: "igual", valor_si: "",
  campo_poner: "folio_factura", valor_poner: "", modo: "si_vacio", nota: "" });

function ReglasPanel({ unidad, esAdmin }) {
  const [reglas, setReglas] = useState(null);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const cargar = async () => {
    const { data, error: e } = await supabase.from("reglas_transacciones").select("*").order("orden").order("created_at");
    if (e) setError(e.message); else setReglas(data || []);
  };
  useEffect(() => { cargar(); }, []);
  const visibles = (reglas || []).filter((r) => !r.unidad || r.unidad === unidad);
  const guardar = async () => {
    const r = editando;
    if (r.operador !== "vacio" && !String(r.valor_si || "").trim()) { setError("Escribe el valor de la condición."); return; }
    if (r.campo_si === r.campo_poner) { setError("El campo a llenar debe ser distinto al de la condición."); return; }
    setGuardando(true); setError("");
    const { id, created_at, created_by, ...datos } = r;
    const fila = { ...datos, unidad: datos.unidad || null, orden: Number(datos.orden) || 0, valor_si: datos.operador === "vacio" ? null : String(datos.valor_si).trim(),
      valor_poner: String(datos.valor_poner ?? "").trim(), updated_at: new Date().toISOString() };
    const res = id ? await supabase.from("reglas_transacciones").update(fila).eq("id", id) : await supabase.from("reglas_transacciones").insert(fila);
    setGuardando(false);
    if (res.error) { setError(res.error.message); return; }
    setEditando(null); cargar();
  };
  const alternar = async (r) => {
    const { error: e } = await supabase.from("reglas_transacciones").update({ activa: !r.activa, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (e) setError(e.message); else cargar();
  };
  const borrar = async (r) => {
    if (!window.confirm("¿Borrar esta regla? Las transacciones que ya cambió no se tocan.")) return;
    const { error: e } = await supabase.from("reglas_transacciones").delete().eq("id", r.id);
    if (e) setError(e.message); else cargar();
  };
  const texto = (r) => `Si ${etiquetaCampoRegla(r.campo_si)} ${OPERADORES_REGLA.find((o) => o.value === r.operador)?.label || r.operador}${r.operador === "vacio" ? "" : ` “${r.valor_si}”`}`;
  return (
    <Panel title="Reglas de transacciones"
      subtitle="Se aplican solas al crear o cambiar una transacción (formulario, Pegar desde Excel, importaciones, Crear desde carpeta). Al cambiar una transacción, solo si se tocó el campo de la condición o el que la regla llena."
      right={esAdmin && <Button onClick={() => { setError(""); setEditando(reglaVacia(null)); }}>+ Nueva regla</Button>}>
      {error && <div style={{ fontSize: 12.5, color: T.red, marginBottom: 10 }}>{error}</div>}
      {!reglas ? <div style={{ fontSize: 12.5, color: T.textFaint }}>Cargando…</div> : !visibles.length ? (
        <div style={{ fontSize: 12.5, color: T.textFaint }}>Todavía no hay reglas.</div>
      ) : (
        <table style={tableStyle}>
          <thead><tr>
            <th style={thStyle}>Activa</th><th style={thStyle}>Compañía</th><th style={thStyle}>Condición</th>
            <th style={thStyle}>Entonces</th><th style={thStyle}>Cuándo</th><th style={thStyle}>Nota</th>{esAdmin && <th style={thStyle} />}
          </tr></thead>
          <tbody>
            {visibles.map((r) => (
              <tr key={r.id} style={{ opacity: r.activa ? 1 : 0.55 }}>
                <td style={tdStyle}><input type="checkbox" checked={!!r.activa} disabled={!esAdmin} onChange={() => alternar(r)} /></td>
                <td style={tdStyle}>{r.unidad || "Todas"}</td>
                <td style={tdStyle}>{texto(r)}</td>
                <td style={tdStyle}><b>{etiquetaCampoRegla(r.campo_poner)}</b> = “{r.valor_poner}”</td>
                <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{r.modo === "si_vacio" ? "Solo si está vacío" : "Siempre"}</td>
                <td style={{ ...tdStyle, color: T.textDim }}>{r.nota || "—"}</td>
                {esAdmin && (
                  <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                    <IconButton icon="✎" label="Editar" onClick={() => { setError(""); setEditando({ ...r, valor_si: r.valor_si || "" }); }} />{" "}
                    <IconButton icon="✕" label="Borrar" tone={T.red} onClick={() => borrar(r)} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!esAdmin && <div style={{ fontSize: 11.5, color: T.textFaint, marginTop: 10 }}>Solo un administrador puede crear o cambiar reglas.</div>}
      {editando && (
        <Modal title={editando.id ? "Editar regla" : "Nueva regla"} width={720} onClose={() => setEditando(null)}>
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <span style={{ fontWeight: 700, paddingBottom: 8 }}>Si</span>
              <Field label="Campo" style={{ flex: "1 1 180px" }}>
                <Select value={editando.campo_si} onChange={(e) => setEditando({ ...editando, campo_si: e.target.value })}>
                  {CAMPOS_REGLA.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </Select>
              </Field>
              <Field label="Condición" style={{ flex: "0 0 150px" }}>
                <Select value={editando.operador} onChange={(e) => setEditando({ ...editando, operador: e.target.value })}>
                  {OPERADORES_REGLA.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </Field>
              {editando.operador !== "vacio" && (
                <Field label="Valor (sin importar mayúsculas)" style={{ flex: "1 1 180px" }}>
                  <TextInput value={editando.valor_si || ""} onChange={(e) => setEditando({ ...editando, valor_si: e.target.value })} />
                </Field>
              )}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <span style={{ fontWeight: 700, paddingBottom: 8 }}>poner</span>
              <Field label="Campo" style={{ flex: "1 1 180px" }}>
                <Select value={editando.campo_poner} onChange={(e) => setEditando({ ...editando, campo_poner: e.target.value })}>
                  {CAMPOS_REGLA.filter((c) => !c.soloCondicion).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </Select>
              </Field>
              <Field label="Valor" style={{ flex: "1 1 180px" }}>
                {editando.campo_poner === "forma_pago" ? (
                  <Select value={editando.valor_poner} onChange={(e) => setEditando({ ...editando, valor_poner: e.target.value })}>
                    <option value="">—</option>{FORMAS_PAGO.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </Select>
                ) : editando.campo_poner === "metodo_pago" ? (
                  <Select value={editando.valor_poner} onChange={(e) => setEditando({ ...editando, valor_poner: e.target.value })}>
                    <option value="">—</option>{METODOS_PAGO.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </Select>
                ) : (
                  <TextInput value={editando.valor_poner || ""} onChange={(e) => setEditando({ ...editando, valor_poner: e.target.value })} />
                )}
              </Field>
              <Field label="Cuándo" style={{ flex: "0 0 170px" }}>
                <Select value={editando.modo} onChange={(e) => setEditando({ ...editando, modo: e.target.value })}>
                  <option value="si_vacio">Solo si está vacío</option>
                  <option value="siempre">Siempre (lo reemplaza)</option>
                </Select>
              </Field>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Field label="Compañía" style={{ flex: "0 0 160px" }}>
                <Select value={editando.unidad || ""} onChange={(e) => setEditando({ ...editando, unidad: e.target.value || null })}>
                  <option value="">Todas</option>{UNIDAD_KEYS.map((u) => <option key={u} value={u}>{u}</option>)}
                </Select>
              </Field>
              <Field label="Orden" style={{ flex: "0 0 90px" }}>
                <TextInput type="number" value={editando.orden} onChange={(e) => setEditando({ ...editando, orden: e.target.value })} />
              </Field>
              <Field label="Nota (para qué es)" style={{ flex: "1 1 260px" }}>
                <TextInput value={editando.nota || ""} onChange={(e) => setEditando({ ...editando, nota: e.target.value })} />
              </Field>
            </div>
            {error && <div style={{ fontSize: 12.5, color: T.red }}>{error}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button variant="ghost" onClick={() => setEditando(null)}>Cancelar</Button>
              <Button disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Button>
            </div>
          </div>
        </Modal>
      )}
    </Panel>
  );
}''')
rep('''      {sub === "configuracion" && <ConfiguracionPanel unidad={unidad} />}''','''      {sub === "configuracion" && <><ConfiguracionPanel unidad={unidad} /><div style={{ height: 16 }} /><ReglasPanel unidad={unidad} esAdmin={esAdmin} /></>}''')
rep('''  const defsTx = useDefaultsTransaccion(unidad);''','''  const defsTx = useDefaultsTransaccion(unidad);
  const reglasTx = useReglasTransaccion();''')
rep('''    forma_pago: defsTx.forma_pago, metodo_pago: defsTx.metodo_pago,
    referencia_pago: "", categoria: "",
  };
  const [form, setForm] = useState(blank);''','''    forma_pago: defsTx.forma_pago, metodo_pago: defsTx.metodo_pago,
    referencia_pago: "", categoria: "",
  };
  const [form, setForm] = useState(blank);
  /* v3.142.0: las reglas de transacciones se aplican al formulario al momento (la base las
     vuelve a aplicar al guardar). Solo cuando cambia un campo dentro de la MISMA transacción. */
  const prevFormReglas = useRef(null);
  useEffect(() => {
    const prev = prevFormReglas.current;
    prevFormReglas.current = form;
    if (!prev || !reglasTx.length || !form || (prev.id || null) !== (form.id || null)) return;
    const sig = aplicarReglasForm(form, prev, reglasTx, unidad);
    if (sig !== form) setForm(sig);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, reglasTx]);''')
