rep('''  const [borrador, setBorrador] = useState({}); // { [id]: { OSB: "lectura", ... } }''','''  const [borrador, setBorrador] = useState({}); // { [id]: { OSB: "lectura", ... } }
  /* v3.117.0: regiones (grupos de zonas) que puede ver. Vacío = todas. Lo aplica la base. */
  const [regionesCat, setRegionesCat] = useState([]);
  useEffect(() => {
    supabase.from("zonas").select("grupo").then(({ data }) =>
      setRegionesCat([...new Set((data || []).map((z) => z.grupo).filter(Boolean))].sort()));
  }, []);
  const guardarRegiones = async (p, regiones) => {
    setAviso(null); setGuardando(p.id);
    try {
      const { error } = await supabase.rpc("admin_guardar_regiones", { p_usuario: String(p.id), p_regiones: regiones.length ? regiones : null });
      if (error) throw error;
      setEditados((e) => ({ ...e, [p.id]: { ...(e[p.id] || {}), regiones_permitidas: regiones.length ? regiones : null } }));
      setAviso({ tono: "teal", texto: `Regiones de ${p.nombre || p.email}: ${regiones.length ? regiones.join(", ") : "todas"}. Se aplica la próxima vez que recargue la página.` });
    } catch (err) {
      setAviso({ tono: "red", texto: "No se pudieron guardar las regiones: " + (err.message || err) });
    } finally { setGuardando(null); }
  };''')
rep('''              {UNIDAD_KEYS.map((u) => <th key={u} style={{ padding: "8px 10px" }}>{u}</th>)}
              <th style={{ padding: "8px 10px" }} />''','''              {UNIDAD_KEYS.map((u) => <th key={u} style={{ padding: "8px 10px" }}>{u}</th>)}
              <th style={{ padding: "8px 10px" }} title="Transacciones que ve, por región de su zona. Vacío = todas.">Regiones</th>
              <th style={{ padding: "8px 10px" }} />''')
rep('''                <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                  {cambiado(p) && (''','''                <td style={{ padding: "8px 10px", minWidth: 170 }}>
                  {p.es_admin
                    ? <span style={{ fontSize: 11.5, color: T.textFaint }}>Todas (admin)</span>
                    : <MultiSelect opciones={regionesCat} seleccionados={p.regiones_permitidas || []} todosLabel="Todas las regiones" unidadLabel=" regiones"
                        onChange={(v) => guardarRegiones(p, v)} />}
                </td>
                <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                  {cambiado(p) && (''')
rep('''        Quién es administrador se asigna en Supabase. Los usuarios nuevos entran con Edición total en las tres compañías.''','''        Quién es administrador se asigna en Supabase. Los usuarios nuevos entran con Edición total en las tres compañías.
        Regiones: un usuario con regiones elegidas solo ve (y solo puede capturar) transacciones cuya zona es de esas regiones; las que aún no tienen zona sí las ve. Los administradores ven todo.''')
