rep('''/* v3.96.0: marca de renovación de seguro (seguro_renovar_anio). */
const etiquetaSeguroVeh = (v) => (v.seguro_renovar_anio ? `Renovar seguro ${v.seguro_renovar_anio}` : "Sin renovación");''','''/* v3.96.0: marca de renovación de seguro (seguro_renovar_anio).
   v3.103.0: un solo campo por unidad para la renovación del año objetivo: Renovar / No renovar / Sin definir
   (columnas seguro_renovar_anio y seguro_no_renovar_anio, las mismas que usa Vehículos › Seguros). */
const SEGURO_ANIO_OBJ = 2027;
const SEG_OPCIONES = [`Renovar ${SEGURO_ANIO_OBJ}`, `No renovar ${SEGURO_ANIO_OBJ}`, "Sin definir"];
const estadoSeguroVeh = (v) => (v.seguro_renovar_anio === SEGURO_ANIO_OBJ ? "renovar" : v.seguro_no_renovar_anio === SEGURO_ANIO_OBJ ? "no_renovar" : "");
const etiquetaSeguroVeh = (v) => {
  const e = estadoSeguroVeh(v);
  return e === "renovar" ? SEG_OPCIONES[0] : e === "no_renovar" ? SEG_OPCIONES[1] : SEG_OPCIONES[2];
};
const patchSeguroVeh = (v, estado) => ({
  seguro_renovar_anio: estado === "renovar" ? SEGURO_ANIO_OBJ : (v.seguro_renovar_anio === SEGURO_ANIO_OBJ ? null : v.seguro_renovar_anio ?? null),
  seguro_no_renovar_anio: estado === "no_renovar" ? SEGURO_ANIO_OBJ : (v.seguro_no_renovar_anio === SEGURO_ANIO_OBJ ? null : v.seguro_no_renovar_anio ?? null),
});''')
rep('''v.compania, v.seguro_renovar_anio ? etiquetaSeguroVeh(v) : null,''','''v.compania, estadoSeguroVeh(v) ? etiquetaSeguroVeh(v) : null,
    v.combustible, v.adaptaciones, v.actividad, v.uso, v.tipo_carga,''')
# form
rep('''  responsables: [], gps: "", notas: "", seguro_renovar_anio: "",
  placas_estado''','''  responsables: [], gps: "", notas: "", seguro_renovar_anio: "", _seguro: "",
  placas_estado''')
rep('''    seguro_renovar_anio: inicial && inicial.seguro_renovar_anio != null ? String(inicial.seguro_renovar_anio) : "" });''','''    seguro_renovar_anio: inicial && inicial.seguro_renovar_anio != null ? String(inicial.seguro_renovar_anio) : "",
    _seguro: inicial ? estadoSeguroVeh(inicial) : "" });''')
rep('''        actividad: txtVeh(f.actividad) || null,
      });''','''        actividad: txtVeh(f.actividad) || null,
        ...patchSeguroVeh(inicial || {}, f._seguro),
      });''')
rep('''        <Field label="Tipo de carga">''','''        <Field label={`Seguro ${SEGURO_ANIO_OBJ}`}>
          <Select value={f._seguro} onChange={(e) => set("_seguro", e.target.value)}>
            <option value="">Sin definir</option>
            <option value="renovar">Renovar</option>
            <option value="no_renovar">No renovar</option>
          </Select>
        </Field>
        <Field label="Tipo de carga">''')
# columna
rep('''  { key: "placas", label: "Placas" },
  { key: "placas_estado", label: "Edo. Placas" },''','''  { key: "seguro", label: `Seguro ${SEGURO_ANIO_OBJ}` },
  { key: "placas", label: "Placas" },
  { key: "placas_estado", label: "Edo. Placas" },''')
rep('''  { value: "combustible", label: "Combustible" },
  { value: "tipo_carga", label: "Tipo de carga" },''','''  { value: "_seguro", label: `Seguro ${SEGURO_ANIO_OBJ}` },
  { value: "combustible", label: "Combustible" },
  { value: "tipo_carga", label: "Tipo de carga" },''')
rep('''      seguro: (v) => v.seguro_renovar_anio || 0,''','''      seguro: (v) => ({ renovar: 1, no_renovar: 2 }[estadoSeguroVeh(v)] || 3),''')
rep('''      case "seguro":
        return v.seguro_renovar_anio ? <Pill tone="teal">Renovar {v.seguro_renovar_anio}</Pill> : <span style={{ color: T.textFaint }}>—</span>;''','''      case "seguro": {
        const e = estadoSeguroVeh(v);
        const color = e === "renovar" ? T.teal : e === "no_renovar" ? T.red : T.amber;
        return (
          <select
            value={e}
            onClick={(ev) => ev.stopPropagation()}
            onChange={(ev) => {
              const nuevo = ev.target.value;
              vehiculosApi.update(v.id, patchSeguroVeh(v, nuevo)).catch((err) => alert("No se pudo guardar: " + (err.message || err)));
            }}
            title={`Renovación de seguro ${SEGURO_ANIO_OBJ}`}
            style={{ width: "100%", background: "transparent", color, border: `1px solid ${color}55`, borderRadius: 6,
                     padding: "2px 4px", fontSize: 11.5, fontWeight: 600, fontFamily: T.fontUI, cursor: "pointer" }}
          >
            <option value="renovar">Renovar</option>
            <option value="no_renovar">No renovar</option>
            <option value="">Sin definir</option>
          </select>
        );
      }''')
rep('''agruparRows(filas.map((v) => ({ ...v, _ubic: nombreUbic(v.ubicacion) || "", _proyectos: (v.proyectos || []).join(", ") })), groupBys, "_ninguno")''','''agruparRows(filas.map((v) => ({ ...v, _ubic: nombreUbic(v.ubicacion) || "", _proyectos: (v.proyectos || []).join(", "), _seguro: etiquetaSeguroVeh(v) })), groupBys, "_ninguno")''')
rep('''            : k === "ubicacion" ? nombreUbic(v.ubicacion) || "" : k === "smi" ? smiAbiertas(v) : v[k]);''','''            : k === "ubicacion" ? nombreUbic(v.ubicacion) || "" : k === "smi" ? smiAbiertas(v) : k === "seguro" ? etiquetaSeguroVeh(v) : v[k]);''')
rep('''            valorGrupo: (v, k) => (k === "_ubic" ? nombreUbic(v.ubicacion) || "" : k === "_proyectos" ? (v.proyectos || []).join(", ") : v[k]),''','''            valorGrupo: (v, k) => (k === "_ubic" ? nombreUbic(v.ubicacion) || "" : k === "_proyectos" ? (v.proyectos || []).join(", ") : k === "_seguro" ? etiquetaSeguroVeh(v) : v[k]),''')
# filtro
rep('''  const [tipos, setTipos] = useSessionSetState("veh:f:tipos", []);
  const [proyectos''','''  const [tipos, setTipos] = useSessionSetState("veh:f:tipos", []);
  const [seguroF, setSeguroF] = useSessionSetState("veh:f:seguro", []);
  const [proyectos''')
rep('''      admin: [...admin], tipos: [...tipos], proyectos: [...proyectos],
    }),
    [vehiculos, companias, ubics, funcional, admin, tipos, proyectos]''','''      admin: [...admin], tipos: [...tipos], proyectos: [...proyectos], seguro: [...seguroF],
    }),
    [vehiculos, companias, ubics, funcional, admin, tipos, proyectos, seguroF]''')
rep('''        <MultiSelect opciones={VEH_EST_ADMIN} seleccionados={[...admin]} onChange={(v) => setAdmin(new Set(v))} todosLabel="Todo est. admin." unidadLabel=" estatus" />
      </div>''','''        <MultiSelect opciones={VEH_EST_ADMIN} seleccionados={[...admin]} onChange={(v) => setAdmin(new Set(v))} todosLabel="Todo est. admin." unidadLabel=" estatus" />
        <MultiSelect opciones={SEG_OPCIONES} seleccionados={[...seguroF]} onChange={(v) => setSeguroF(new Set(v))} todosLabel={`Seguro ${SEGURO_ANIO_OBJ}: todos`} unidadLabel=" opciones" />
      </div>''')
