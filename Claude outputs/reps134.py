rep('''const STATUS_FACTURA = ["Emitida", "Pagada", "Cancelada"];''','''const STATUS_FACTURA = ["Emitida", "Pagada", "Cancelada"];
/* v3.134.0: agrupación de Facturas, como en el resto de la app. */
const GROUP_OPCIONES_FACTURAS = [
  { value: "_contrato", label: "Contrato" },
  { value: "proyecto", label: "Proyecto" },
  { value: "_grupoProy", label: "Grupo de proyecto" },
  { value: "status", label: "Status" },
  { value: "cliente", label: "Cliente" },
  { value: "_anio", label: "Año de emisión" },
  { value: "_mes", label: "Mes de emisión" },
  { value: "moneda", label: "Moneda" },
];''')
rep('''function FacturasTab({ unidad, proyectos = [], soloLectura = false }) {
  const api = useCollection("facturas_emitidas", "fecha_emision", { withAudit: true });''','''function FacturasTab({ unidad, proyectos = [], soloLectura = false }) {
  const api = useCollection("facturas_emitidas", "fecha_emision", { withAudit: true });
  const proyCatApi = useCollection("proyectos", "nombre");
  const [groupBys, setGroupBys] = usePrefState("pref-facturas-groupbys", [], sanearGroupBys(GROUP_OPCIONES_FACTURAS));
  const [collapsed, setCollapsed] = useState(new Set());
  const toggleGroup = (path) => setCollapsed((prev) => alternarEnSet(prev, path));
  const [fContratos, setFContratos] = useSessionState(`ss-facturas-contratos-${unidad}`, []);''')
rep('''  const filtradas = deUnidad.filter((f) => (!fStatus || f.status === fStatus) && (!fProyecto || f.proyecto === fProyecto)
    && (!q || [f.folio, f.cliente, f.proyecto, f.notas, numContrato(f.contrato_id)].some((v) => String(v || "").toLowerCase().includes(q))));''','''  const SIN_CONTRATO = "Sin contrato";
  const etiquetaContrato = (id) => numContrato(id) || SIN_CONTRATO;
  const opcionesContrato = [...contratosF.map((c) => c.numero), ...(deUnidad.some((f) => !numContrato(f.contrato_id)) ? [SIN_CONTRATO] : [])];
  const filtradas = deUnidad.filter((f) => (!fStatus || f.status === fStatus) && (!fProyecto || f.proyecto === fProyecto)
    && (!fContratos.length || fContratos.includes(etiquetaContrato(f.contrato_id)))
    && (!q || [f.folio, f.cliente, f.proyecto, f.notas, numContrato(f.contrato_id)].some((v) => String(v || "").toLowerCase().includes(q))));''')
rep('''  const columnas = [
    { key: "folio", label: "Folio" },
    { key: "cliente", label: "Cliente" },''','''  /* Agrupación: campos derivados para los grupos. Las canceladas no suman en el total del grupo. */
  const grupoDeProyecto = (nombre) => (proyCatApi.rows.find((p) => p.unidad === unidad && p.nombre === nombre)?.grupo || "").trim();
  const agrupadoFac = useMemo(() => (groupBys.length
    ? agruparRows(ordenadas.map((f) => ({
        ...f,
        _contrato: etiquetaContrato(f.contrato_id),
        _grupoProy: grupoDeProyecto(f.proyecto) || f.proyecto || "",
        _anio: String(f.fecha_emision || "").slice(0, 4),
        _mes: f.fecha_emision ? `${String(f.fecha_emision).slice(0, 7)} · ${MESES[Number(String(f.fecha_emision).slice(5, 7)) - 1] || ""}` : "",
        _importeVig: f.status === "Cancelada" ? 0 : Number(f.importe) || 0,
      })), groupBys, "_importeVig")
    : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [ordenadas, groupBys, contratosF, proyCatApi.rows]);
  const pagFac = usePaginacion("facturas", ordenadas, { agrupado: agrupadoFac, reinicio: [buscar, fStatus, fProyecto, fContratos, sort, groupBys, unidad] });
  const infoGrupoFac = (filas) => {
    const porCobrar = sumaGrupoPorMoneda(filas.filter((f) => f.status === "Emitida"), "importe");
    const cobrado = sumaGrupoPorMoneda(filas.filter((f) => f.status === "Pagada"), "importe");
    return (
      <span style={{ fontSize: 11.5, color: T.textDim, display: "inline-flex", gap: 10, flexWrap: "wrap" }}>
        {cobrado.length > 0 && <span>Cobrado <b style={{ color: T.teal, fontFamily: T.fontMono }}>{cobrado.map(([m, v]) => money(v, m)).join(" · ")}</b></span>}
        {porCobrar.length > 0 && <span>Por cobrar <b style={{ color: T.amber, fontFamily: T.fontMono }}>{porCobrar.map(([m, v]) => money(v, m)).join(" · ")}</b></span>}
      </span>
    );
  };

  const columnas = [
    { key: "folio", label: "Folio" },
    { key: "cliente", label: "Cliente" },''')
rep('''          <Field label="Proyecto" style={{ flex: "0 0 200px" }}>
            <Select value={fProyecto} onChange={(e) => setFProyecto(e.target.value)}>
              <option value="">Todos</option>
              {proyectosDeFacturas.map((p) => <option key={p}>{p}</option>)}
            </Select>
          </Field>
          {(buscar || fStatus || fProyecto) && (
            <Button variant="ghost" onClick={() => { setBuscar(""); setFStatus(""); setFProyecto(""); }}>Limpiar filtros</Button>
          )}
        </div>''','''          <Field label="Proyecto" style={{ flex: "0 0 200px" }}>
            <Select value={fProyecto} onChange={(e) => setFProyecto(e.target.value)}>
              <option value="">Todos</option>
              {proyectosDeFacturas.map((p) => <option key={p}>{p}</option>)}
            </Select>
          </Field>
          <Field label="Contrato" style={{ flex: "0 0 200px" }}>
            <MultiSelect opciones={opcionesContrato} seleccionados={fContratos} onChange={setFContratos}
              todosLabel="Todos los contratos" unidadLabel=" contratos" />
          </Field>
          {(buscar || fStatus || fProyecto || fContratos.length > 0) && (
            <Button variant="ghost" onClick={() => { setBuscar(""); setFStatus(""); setFProyecto(""); setFContratos([]); }}>Limpiar filtros</Button>
          )}
          <div style={{ flex: 1 }} />
          <GroupByControl options={GROUP_OPCIONES_FACTURAS} value={groupBys}
            onChange={(v) => { setGroupBys(v); setCollapsed(new Set()); }}
            maxLevels={3} groupedTree={agrupadoFac} collapsed={collapsed} setCollapsed={setCollapsed} />
          {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoFac)))}>Contraer todo</Button>}
        </div>''')
rep('''              <tbody>
                {ordenadas.map((f) => {
                  const adj = adjPor[f.id] || new Set();''','''              <tbody>
                {groupBys.length
                  ? buildGroupedTrs(pagFac.agrupado, "", collapsed, toggleGroup, columnas.length, 0, (f) => renderFilaFac(f),
                      Object.fromEntries(GROUP_OPCIONES_FACTURAS.map((o) => [o.value, o.label])), { n: pagFac.offset }, null, null, null, null, infoGrupoFac)
                  : pagFac.filas.map((f) => renderFilaFac(f))}
                {false && ordenadas.map((f) => {
                  const adj = adjPor[f.id] || new Set();''')
rep('''                {!ordenadas.length && (
                  <tr><td colSpan={columnas.length} style={{ ...tdStyle, textAlign: "center", color: T.textFaint }}>Ninguna factura coincide con los filtros</td></tr>
                )}
              </tbody>
            </table>
          </div>''','''                {!ordenadas.length && (
                  <tr><td colSpan={columnas.length} style={{ ...tdStyle, textAlign: "center", color: T.textFaint }}>Ninguna factura coincide con los filtros</td></tr>
                )}
              </tbody>
            </table>
            <Paginador pag={pagFac} etiqueta="facturas" />
          </div>''')
# v3.134.0: al abrir una factura desde un grupo, se quitan los campos derivados (_contrato, _mes...) antes de editar.
