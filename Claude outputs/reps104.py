rep('''function VehiculoModal({ inicial, ubicaciones, proyectosOpciones, companiasOpciones, onGuardar, onClose, perfilesApi, registro }) {''','''/* v3.104.0: texto predictivo en el diálogo del vehículo con los valores que ya existen en la base.
   Junta variantes que solo difieren en mayúsculas/espacios y propone la escritura más usada. */
function valoresVeh(vehiculos, campo, filtro) {
  const m = new Map();
  (vehiculos || []).forEach((v) => {
    if (filtro && !filtro(v)) return;
    const s = String(v[campo] ?? "").trim().replace(/\\s+/g, " ");
    if (!s) return;
    const k = s.toUpperCase();
    if (!m.has(k)) m.set(k, new Map());
    const vs = m.get(k); vs.set(s, (vs.get(s) || 0) + 1);
  });
  return [...m.values()].map((vs) => [...vs.entries()].sort((a, b) => b[1] - a[1])[0][0]).sort((a, b) => a.localeCompare(b, "es"));
}

function VehiculoModal({ inicial, ubicaciones, proyectosOpciones, companiasOpciones, onGuardar, onClose, perfilesApi, registro, todos = [] }) {''')
rep('''  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));

  const toggleProyecto''','''  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  const sug = useMemo(() => {
    const o = {};
    ["fabricante", "subtipo", "placas_estado", "tipo_carga", "uso", "adaptaciones", "actividad"].forEach((c) => { o[c] = valoresVeh(todos, c); });
    o.modeloTodos = valoresVeh(todos, "modelo");
    return o;
  }, [todos]);
  // Modelos: si ya hay fabricante, primero los de ese fabricante.
  const modelosSug = useMemo(() => {
    const fab = txtVeh(f.fabricante).toUpperCase();
    if (!fab) return sug.modeloTodos;
    const deFab = valoresVeh(todos, "modelo", (v) => txtVeh(v.fabricante).toUpperCase() === fab);
    return deFab.length ? deFab : sug.modeloTodos;
  }, [f.fabricante, todos, sug]);
  const lista = (id, valores) => <datalist id={id}>{valores.map((x) => <option key={x} value={x} />)}</datalist>;

  const toggleProyecto''')
rep('''placeholder="VER" />''','''placeholder="VER" list="veh-sug-placas_estado" autoComplete="off" />''')
rep('''placeholder="Toyota" />''','''placeholder="Toyota" list="veh-sug-fabricante" autoComplete="off" />''')
rep('''<TextInput value={f.subtipo} onChange={(e) => set("subtipo", e.target.value)} placeholder="Plataforma" />''','''<TextInput value={f.subtipo} onChange={(e) => set("subtipo", e.target.value)} placeholder="Plataforma" list="veh-sug-subtipo" autoComplete="off" />''')
rep('''placeholder="Hilux Doble Cabina" />''','''placeholder="Hilux Doble Cabina" list="veh-sug-modelo" autoComplete="off" />''')
rep('''placeholder="Normal / Materiales peligrosos" />''','''placeholder="Normal / Materiales peligrosos" list="veh-sug-tipo_carga" autoComplete="off" />''')
rep('''placeholder="Carga comercial" />''','''placeholder="Carga comercial" list="veh-sug-uso" autoComplete="off" />''')
rep('''placeholder="Plataforma con barandales" />''','''placeholder="Plataforma con barandales" list="veh-sug-adaptaciones" autoComplete="off" />''')
rep('''placeholder="Movimientos diversos" />''','''placeholder="Movimientos diversos" list="veh-sug-actividad" autoComplete="off" />''')
rep('''      {registro && <div style={{ marginTop: 14 }}><AutoriaCaption record={registro} perfilesApi={perfilesApi} /></div>}''','''      {["fabricante", "subtipo", "placas_estado", "tipo_carga", "uso", "adaptaciones", "actividad"].map((c) => <React.Fragment key={c}>{lista(`veh-sug-${c}`, sug[c])}</React.Fragment>)}
      {lista("veh-sug-modelo", modelosSug)}
      {registro && <div style={{ marginTop: 14 }}><AutoriaCaption record={registro} perfilesApi={perfilesApi} /></div>}''')
rep('''          ubicaciones={ubicaciones}
          proyectosOpciones={proyectosOpciones}
          companiasOpciones={companiasOpciones}
          perfilesApi={perfilesApi}
          onGuardar={guardar}''','''          ubicaciones={ubicaciones}
          proyectosOpciones={proyectosOpciones}
          companiasOpciones={companiasOpciones}
          perfilesApi={perfilesApi}
          todos={todosVehiculos || vehiculos}
          onGuardar={guardar}''')
rep('''function FlotillaPanel({ vehiculos, vehiculosApi,''','''function FlotillaPanel({ vehiculos, todosVehiculos, vehiculosApi,''')
rep('''        <FlotillaPanel
          vehiculos={filtrados}''','''        <FlotillaPanel
          vehiculos={filtrados}
          todosVehiculos={vehiculos}''')
