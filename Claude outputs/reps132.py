rep('''  const [collapsed, setCollapsed] = useState(new Set());
  const toggleGroup = (path) => setCollapsed((prev) => alternarEnSet(prev, path));

  const nombreUbic = (cod) => (ubicaciones.find((u) => u.codigo === cod) || {}).nombre || cod;

  const smiPorVehiculo = useMemo(() => {''','''  const [collapsed, setCollapsed] = useState(new Set());
  const toggleGroup = (path) => setCollapsed((prev) => alternarEnSet(prev, path));
  /* v3.132.0: selección de vehículos para sacar un reporte solo con esos. Se guarda en la sesión
     (no se pierde al cambiar de pestaña) y "Solo seleccionados" deja ver únicamente esos. */
  const [selArr, setSelArr] = useSessionState("veh:seleccion", []);
  const sel = useMemo(() => new Set(selArr), [selArr]);
  const [soloSel, setSoloSel] = useSessionState("veh:solo-sel", false);
  const alternarSel = (id) => setSelArr((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));

  const nombreUbic = (cod) => (ubicaciones.find((u) => u.codigo === cod) || {}).nombre || cod;

  const smiPorVehiculo = useMemo(() => {''')
rep('''    const buscados = vehiculos.filter((v) => coincideBusqueda(v, busqueda));
    return sortRows(buscados, sort, {''','''    const buscados = vehiculos.filter((v) => coincideBusqueda(v, busqueda) && (!soloSel || !sel.size || sel.has(v.id)));
    return sortRows(buscados, sort, {''')
rep('''  }, [vehiculos, busqueda, sort, smiPorVehiculo, ubicaciones]);

  const guardar = async (datos) => {
    if (editando && editando.id) await vehiculosApi.update(editando.id, datos);''','''  }, [vehiculos, busqueda, sort, smiPorVehiculo, ubicaciones, soloSel, sel]);
  const nSelVis = filas.filter((v) => sel.has(v.id)).length;
  const todosVisSel = filas.length > 0 && nSelVis === filas.length;
  const alternarTodosVis = () => {
    const ids = filas.map((v) => v.id);
    setSelArr((xs) => (todosVisSel ? xs.filter((x) => !ids.includes(x)) : [...new Set([...xs, ...ids])]));
  };

  const guardar = async (datos) => {
    if (editando && editando.id) await vehiculosApi.update(editando.id, datos);''')
rep('''                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        {smis.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandido(abierto ? null : v.id)}''','''                      <td style={{ ...tdStyle, textAlign: "center", whiteSpace: "nowrap" }}>
                        <input type="checkbox" checked={sel.has(v.id)} title="Seleccionar para el reporte"
                          onClick={(ev) => ev.stopPropagation()} onChange={() => alternarSel(v.id)}
                          style={{ cursor: "pointer", verticalAlign: "middle", marginRight: smis.length ? 4 : 0 }} />
                        {smis.length > 0 && (
                          <button
                            type="button"
                            onClick={(ev) => { ev.stopPropagation(); setExpandido(abierto ? null : v.id); }}''')
rep('''        <span style={{ fontSize: 12, color: T.textDim }}>
          {filas.length} {filas.length === 1 ? "unidad" : "unidades"}
        </span>
        <div style={{ flex: 1 }} />
        <GroupByControl options={VEH_GRUPOS} value={groupBys}''','''        <span style={{ fontSize: 12, color: T.textDim }}>
          {filas.length} {filas.length === 1 ? "unidad" : "unidades"}
        </span>
        {sel.size > 0 && (
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12, padding: "3px 8px", borderRadius: 6,
            background: `${T.accent}14`, border: `1px solid ${T.accent}55`, color: T.accent }}>
            <b>{sel.size}</b> {sel.size === 1 ? "seleccionado" : "seleccionados"}
            <label style={{ display: "inline-flex", gap: 4, alignItems: "center", cursor: "pointer", color: T.text }}>
              <input type="checkbox" checked={!!soloSel} onChange={(e) => setSoloSel(e.target.checked)} /> Solo seleccionados
            </label>
            <button type="button" onClick={() => { setSelArr([]); setSoloSel(false); }}
              style={{ border: "none", background: "transparent", color: T.textDim, cursor: "pointer", fontSize: 12, textDecoration: "underline" }}>Limpiar</button>
          </span>
        )}
        <div style={{ flex: 1 }} />
        <GroupByControl options={VEH_GRUPOS} value={groupBys}''')
rep('''        <Button variant="ghost" disabled={!filas.length} onClick={() => {
          const smiAbiertas = (v) => (smiPorVehiculo[v.id] || []).filter((m) => m.estatus === "Solicitado" || m.estatus === "En proceso").length;''','''        <Button variant="ghost" disabled={!filas.length} title={sel.size ? "Exporta solo los vehículos seleccionados, con las columnas y el agrupamiento de la vista" : "Exporta lo que se ve (con las columnas y el agrupamiento de la vista)"} onClick={() => {
          const smiAbiertas = (v) => (smiPorVehiculo[v.id] || []).filter((m) => m.estatus === "Solicitado" || m.estatus === "En proceso").length;
          const filasRep = sel.size ? vehiculos.filter((v) => sel.has(v.id)) : filas;
          const filasOrden = sel.size ? filas.filter((v) => sel.has(v.id)).concat(filasRep.filter((v) => !filas.some((f) => f.id === v.id))) : filas;''')
rep('''            titulo: "Flotilla", archivo: `Flotilla ${hoyLocalISO()}.xlsx`, filas,''','''            titulo: sel.size ? `Flotilla · ${filasOrden.length} seleccionados` : "Flotilla",
            archivo: `Flotilla ${sel.size ? `seleccion (${filasOrden.length}) ` : ""}${hoyLocalISO()}.xlsx`, filas: filasOrden,''')
rep('''        }}>Exportar Excel</Button>
        <Button onClick={() => setEditando({})}>Nuevo vehículo</Button>''','''        }}>{sel.size ? `Exportar Excel (${sel.size})` : "Exportar Excel"}</Button>
        <Button onClick={() => setEditando({})}>Nuevo vehículo</Button>''')
rep('''                          minWidth: 34 + 40 + 76 + visible.reduce((s, c) => s + colWidthsVeh.getWidth(c.key), 0) }}>
            <colgroup>
              <col style={{ width: 34 }} /><col style={{ width: 40 }} />''','''                          minWidth: 50 + 40 + 76 + visible.reduce((s, c) => s + colWidthsVeh.getWidth(c.key), 0) }}>
            <colgroup>
              <col style={{ width: 50 }} /><col style={{ width: 40 }} />''')
rep('''                <th style={{ ...thStyle, width: 34 }}></th>
                <th style={{ ...thStyle, width: 40 }}>#</th>
                {visible.map((c) => (
                  <SortableTh key={c.key} label={c.label} sortKey={c.key} sort={sort} setSort={setSort}
                    width={colWidthsVeh.getWidth(c.key)}''','''                <th style={{ ...thStyle, width: 50, textAlign: "center" }}>
                  <input type="checkbox" checked={todosVisSel} title={todosVisSel ? "Quitar los que se ven de la selección" : "Seleccionar todos los que se ven"}
                    ref={(el) => { if (el) el.indeterminate = nSelVis > 0 && !todosVisSel; }}
                    onChange={alternarTodosVis} style={{ cursor: "pointer" }} />
                </th>
                <th style={{ ...thStyle, width: 40 }}>#</th>
                {visible.map((c) => (
                  <SortableTh key={c.key} label={c.label} sortKey={c.key} sort={sort} setSort={setSort}
                    width={colWidthsVeh.getWidth(c.key)}''')
