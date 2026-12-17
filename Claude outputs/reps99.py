global body
# ---------------- FLOTILLA ----------------
rep('''function FlotillaPanel({''','''/* v3.99.0: Agrupar por (hasta 3 niveles) en las tablas de Vehículos. */
const VEH_GRUPOS = [
  { value: "compania", label: "Compañía" },
  { value: "_ubic", label: "Ubicación" },
  { value: "estatus_funcional", label: "Est. funcional" },
  { value: "estatus_operacional", label: "Est. operacional" },
  { value: "estatus_administrativo", label: "Est. administrativo" },
  { value: "tipo", label: "Tipo" },
  { value: "subtipo", label: "Subtipo" },
  { value: "fabricante", label: "Fabricante" },
  { value: "modelo", label: "Modelo" },
  { value: "anio", label: "Año" },
  { value: "_proyectos", label: "Proyectos" },
];
const MTTO_GRUPOS = [
  { value: "_eco", label: "Vehículo" },
  { value: "_cia", label: "Compañía" },
  { value: "zona", label: "Zona" },
  { value: "anio", label: "Año" },
  { value: "tipo_mtto", label: "Tipo" },
  { value: "estatus", label: "Estatus" },
  { value: "proveedor", label: "Proveedor" },
];
const sinResumenGrupo = () => null;

function FlotillaPanel({''')
rep('''  const { visible, hidden, toggle, showAll } = useColumnVisibility("veh:columnas", COLUMNAS_VEHICULOS);''','''  const { visible, hidden, toggle, showAll } = useColumnVisibility("veh:columnas", COLUMNAS_VEHICULOS);
  const [groupBys, setGroupBys] = usePrefState("pref-veh-groupbys", [], sanearGroupBys(VEH_GRUPOS));
  const [collapsed, setCollapsed] = useState(new Set());
  const toggleGroup = (path) => setCollapsed((prev) => alternarEnSet(prev, path));''')
rep('''  const pagVeh = usePaginacion("vehiculos", filas, { reinicio: [busqueda, sort, filas.length] });''','''  const agrupadoVeh = useMemo(() => (groupBys.length
    ? agruparRows(filas.map((v) => ({ ...v, _ubic: nombreUbic(v.ubicacion) || "", _proyectos: (v.proyectos || []).join(", ") })), groupBys, "_ninguno")
    : null), [filas, groupBys, ubicaciones]);
  const pagVeh = usePaginacion("vehiculos", filas, { agrupado: agrupadoVeh, reinicio: [busqueda, sort, filas.length, groupBys] });''')
rep('''        <ColumnVisibilityControl columns={COLUMNAS_VEHICULOS} hidden={hidden} onToggle={toggle} onShowAll={showAll} />
        <Button onClick={() => setEditando({})}>Nuevo vehículo</Button>''','''        <GroupByControl options={VEH_GRUPOS} value={groupBys}
          onChange={(v) => { setGroupBys(v); setCollapsed(new Set()); }}
          maxLevels={3} groupedTree={agrupadoVeh} collapsed={collapsed} setCollapsed={setCollapsed} />
        {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoVeh)))}>Contraer todo</Button>}
        <ColumnVisibilityControl columns={COLUMNAS_VEHICULOS} hidden={hidden} onToggle={toggle} onShowAll={showAll} />
        <Button onClick={() => setEditando({})}>Nuevo vehículo</Button>''')
# convertir el map de filas en una función
i0 = body.index('''              {pagVeh.filas.map((v, i) => {''')
i1 = body.index('''                return (
                  <React.Fragment key={v.id}>''', i0)
i2 = body.index('''                  </React.Fragment>
                );
              })}''', i1)
fin = body.index("})}", i2) + 3
pre = body[i0:i1]   # "{pagVeh.filas.map((v, i) => {" + const smis/abierto
cuerpo = body[i1:i2] + "                  </React.Fragment>\n                );\n"
pre_lines = pre.split("\n",1)[1]   # quita la línea del map
nuevo_fn = "  const renderFilaVeh = (v, depth, n) => {\n" + pre_lines + cuerpo + "  };\n\n"
nuevo_fn = nuevo_fn.replace('''<td style={{ ...tdStyle, color: T.textFaint, fontFamily: T.fontMono, fontSize: 11 }}>{i + 1}</td>''','''<td style={{ ...tdStyle, color: T.textFaint, fontFamily: T.fontMono, fontSize: 11 }}>{n}</td>''')
assert "{n}</td>" in nuevo_fn
# el Paginador estaba dentro del detalle de SMI: se saca
nuevo_fn = nuevo_fn.replace('''          <Paginador pag={pagVeh} etiqueta="vehículos" />
''','')
body = body[:i0] + '''              {groupBys.length
                ? buildGroupedTrs(pagVeh.agrupado, "", collapsed, toggleGroup, visible.length + 3, 0, renderFilaVeh,
                    Object.fromEntries(VEH_GRUPOS.map((o) => [o.value, o.label])), { n: pagVeh.offset }, sinResumenGrupo)
                : pagVeh.filas.map((v, i) => renderFilaVeh(v, 0, pagVeh.offset + i + 1))}''' + body[fin:]
k = body.index('''  const pagVeh = usePaginacion("vehiculos"''')
k = body.index("\n", body.index("});", k)) + 1
body = body[:k] + nuevo_fn + body[k:]
# Paginador después de la tabla de flotilla
j = body.index('''                : pagVeh.filas.map((v, i) => renderFilaVeh(v, 0, pagVeh.offset + i + 1))}''')
j2 = body.index("</table>", j) + len("</table>")
body = body[:j2] + '''
          <Paginador pag={pagVeh} etiqueta="vehículos" />''' + body[j2:]
# ---------------- MANTENIMIENTOS ----------------
rep('''  const pagMtto = usePaginacion("mantenimientos", filas, { reinicio: [sort, filas.length] });''','''  const [groupBys, setGroupBys] = usePrefState("pref-veh-mtto-groupbys", [], sanearGroupBys(MTTO_GRUPOS));
  const [collapsed, setCollapsed] = useState(new Set());
  const toggleGroup = (path) => setCollapsed((prev) => alternarEnSet(prev, path));
  const agrupadoMtto = useMemo(() => (groupBys.length
    ? agruparRows(filas.map((m) => ({ ...m, _eco: (porId[m.vehiculo_id] || {}).no_economico || "", _cia: (porId[m.vehiculo_id] || {}).compania || "" })), groupBys, "costo")
    : null), [filas, groupBys, porId]);
  const pagMtto = usePaginacion("mantenimientos", filas, { agrupado: agrupadoMtto, reinicio: [sort, filas.length, groupBys] });''')
rep('''        <div style={{ flex: 1 }} />
        <Button onClick={() => setEditando({})}>Nueva SMI</Button>''','''        <div style={{ flex: 1 }} />
        <GroupByControl options={MTTO_GRUPOS} value={groupBys}
          onChange={(v) => { setGroupBys(v); setCollapsed(new Set()); }}
          maxLevels={3} groupedTree={agrupadoMtto} collapsed={collapsed} setCollapsed={setCollapsed} />
        {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoMtto)))}>Contraer todo</Button>}
        <Button onClick={() => setEditando({})}>Nueva SMI</Button>''')
rep('''              {pagMtto.filas.map((m, i) => {
                const v = porId[m.vehiculo_id];
                return (
                  <tr key={m.id} data-clic-fila="" onClick={clicFila(() => setEditando(m))}>
                    <td style={{ ...tdStyle, color: T.textFaint, fontFamily: T.fontMono, fontSize: 11 }}>{pagMtto.offset + i + 1}</td>''','''              {groupBys.length
                ? buildGroupedTrs(pagMtto.agrupado, "", collapsed, toggleGroup, 13, 0, renderFilaMtto,
                    Object.fromEntries(MTTO_GRUPOS.map((o) => [o.value, o.label])), { n: pagMtto.offset })
                : pagMtto.filas.map((m, i) => renderFilaMtto(m, 0, pagMtto.offset + i + 1))}
              {/* fila */}
              {false && pagMtto.filas.map((m, i) => {
                const v = porId[m.vehiculo_id];
                return (
                  <tr key={m.id} data-clic-fila="" onClick={clicFila(() => setEditando(m))}>
                    <td style={{ ...tdStyle, color: T.textFaint, fontFamily: T.fontMono, fontSize: 11 }}>{pagMtto.offset + i + 1}</td>''')
