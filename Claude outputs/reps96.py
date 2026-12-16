rep('''    if (f.tipos.length && !f.tipos.includes(v.tipo || SIN_DATO)) return false;
    if (f.proyectos.length) {''','''    if (f.tipos.length && !f.tipos.includes(v.tipo || SIN_DATO)) return false;
    if (f.seguro?.length && !f.seguro.includes(etiquetaSeguroVeh(v))) return false;
    if (f.proyectos.length) {''')
rep('''// Devuelve los vehículos ya filtrados por la barra de filtros compartida.''','''/* v3.96.0: marca de renovación de seguro (seguro_renovar_anio). */
const etiquetaSeguroVeh = (v) => (v.seguro_renovar_anio ? `Renovar seguro ${v.seguro_renovar_anio}` : "Sin renovación");

// Devuelve los vehículos ya filtrados por la barra de filtros compartida.''')
rep('''    v.tipo, v.subtipo, v.modelo, v.notas, v.compania,''','''    v.tipo, v.subtipo, v.modelo, v.notas, v.compania, v.seguro_renovar_anio ? etiquetaSeguroVeh(v) : null,''')
rep('''  responsables: [], gps: "", notas: "",
};''','''  responsables: [], gps: "", notas: "", seguro_renovar_anio: "",
};''')
rep('''  const [f, setF] = useState({ ...VEH_FORM_VACIO, ...(inicial || {}), anio: inicial && inicial.anio != null ? String(inicial.anio) : "" });''','''  const [f, setF] = useState({ ...VEH_FORM_VACIO, ...(inicial || {}), anio: inicial && inicial.anio != null ? String(inicial.anio) : "",
    seguro_renovar_anio: inicial && inicial.seguro_renovar_anio != null ? String(inicial.seguro_renovar_anio) : "" });''')
rep('''        gps: f.gps || null,
        notas: f.notas.trim() || null,
      });
      onClose();''','''        gps: f.gps || null,
        notas: f.notas.trim() || null,
        seguro_renovar_anio: f.seguro_renovar_anio ? Number(f.seguro_renovar_anio) : null,
      });
      onClose();''')
rep('''        <Field label="Placas">
          <TextInput value={f.placas} onChange={(e) => set("placas", e.target.value)} />
        </Field>
        <Field label="VIN">''','''        <Field label="Seguro">
          <Select value={f.seguro_renovar_anio} onChange={(e) => set("seguro_renovar_anio", e.target.value)}>
            <option value="">— Sin renovación —</option>
            {[...new Set([new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() + 2,
              ...(f.seguro_renovar_anio ? [Number(f.seguro_renovar_anio)] : [])])].sort().map((a) => (
              <option key={a} value={String(a)}>Renovar seguro {a}</option>
            ))}
          </Select>
        </Field>
        <Field label="Placas">
          <TextInput value={f.placas} onChange={(e) => set("placas", e.target.value)} />
        </Field>
        <Field label="VIN">''')
rep('''  { key: "anio", label: "Año" },
  { key: "placas", label: "Placas" },''','''  { key: "anio", label: "Año" },
  { key: "seguro", label: "Seguro" },
  { key: "placas", label: "Placas" },''')
rep('''      anio: (v) => v.anio || 0,
    });''','''      anio: (v) => v.anio || 0,
      seguro: (v) => v.seguro_renovar_anio || 0,
    });''')
rep('''      case "estatus_administrativo":
        return <Pill tone={tonoAdmin(v.estatus_administrativo)}>{v.estatus_administrativo}</Pill>;
      case "ubicacion":''','''      case "estatus_administrativo":
        return <Pill tone={tonoAdmin(v.estatus_administrativo)}>{v.estatus_administrativo}</Pill>;
      case "seguro":
        return v.seguro_renovar_anio ? <Pill tone="teal">Renovar {v.seguro_renovar_anio}</Pill> : <span style={{ color: T.textFaint }}>—</span>;
      case "ubicacion":''')
rep('''  const [proyectos, setProyectos] = useSessionSetState("veh:f:proyectos", []);
  const [expandido, setExpandido] = useState(null);''','''  const [proyectos, setProyectos] = useSessionSetState("veh:f:proyectos", []);
  const [seguro, setSeguro] = useSessionSetState("veh:f:seguro", []);
  const [expandido, setExpandido] = useState(null);
  const seguroOpciones = useMemo(() => [...new Set(vehiculos.map(etiquetaSeguroVeh))].sort(), [vehiculos]);''')
rep('''      admin: [...admin], tipos: [...tipos], proyectos: [...proyectos],
    }),
    [vehiculos, companias, ubics, funcional, admin, tipos, proyectos]''','''      admin: [...admin], tipos: [...tipos], proyectos: [...proyectos], seguro: [...seguro],
    }),
    [vehiculos, companias, ubics, funcional, admin, tipos, proyectos, seguro]''')
rep('''        <MultiSelect opciones={VEH_EST_ADMIN} seleccionados={[...admin]} onChange={(v) => setAdmin(new Set(v))} todosLabel="Todo est. admin." unidadLabel=" estatus" />
      </div>''','''        <MultiSelect opciones={VEH_EST_ADMIN} seleccionados={[...admin]} onChange={(v) => setAdmin(new Set(v))} todosLabel="Todo est. admin." unidadLabel=" estatus" />
        <MultiSelect opciones={seguroOpciones} seleccionados={[...seguro]} onChange={(v) => setSeguro(new Set(v))} todosLabel="Todo seguro" unidadLabel=" opciones" />
      </div>''')
