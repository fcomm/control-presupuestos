rep('''  const soloLectura = soloLecturaEn(miPerfil, unidad);''','''  const soloLectura = soloLecturaEn(miPerfil, unidad);
  /* v3.133.0: Dashboard, Contratos y Facturas solo con el permiso "Ver finanzas" (o admin).
     La base también lo hace cumplir (reglas restrictivas en facturas y contratos). */
  const verFinanzas = !!(miPerfil?.es_admin || miPerfil?.ve_finanzas);''')
rep('''  const TABS = [
    { id: "dashboard", label: "Dashboard" },
    { id: "partidas", label: "Partidas" },''','''  const TABS = [
    ...(verFinanzas ? [{ id: "dashboard", label: "Dashboard" }] : []),
    { id: "partidas", label: "Partidas" },''')
rep('''    { id: "contratos", label: "Contratos" },
    { id: "facturas", label: "Facturas" },
    { id: "herramientas", label: "Herramientas" },''','''    ...(verFinanzas ? [{ id: "contratos", label: "Contratos" }, { id: "facturas", label: "Facturas" }] : []),
    { id: "herramientas", label: "Herramientas" },''')
rep('''  if (session === undefined) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: T.bg, fontFamily: T.fontUI, color: T.textFaint, fontSize: 13 }}>''','''  // Sin permiso de finanzas, la pestaña inicial (Dashboard) no existe: se abre Partidas.
  const tabValida = TABS.some((t) => t.id === tab) || !miPerfil;
  useEffect(() => { if (!tabValida) setTab("partidas"); }, [tabValida]);

  if (session === undefined) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: T.bg, fontFamily: T.fontUI, color: T.textFaint, fontSize: 13 }}>''')
rep('''          {tab === "dashboard" && <Dashboard ''','''          {tab === "dashboard" && verFinanzas && <Dashboard ''')
rep('''          {tab === "contratos" && <ContratosClienteTab''','''          {tab === "contratos" && verFinanzas && <ContratosClienteTab''')
rep('''          {tab === "facturas" && <FacturasTab''','''          {tab === "facturas" && verFinanzas && <FacturasTab''')
rep('''    supabase.from("contratos_cliente").select("id, numero, unidad, status").eq("unidad", unidad).order("numero")
      .then(({ data }) => { if (vivo) setContratosCliente(data || []); });''','''    // v3.133.0: por RPC (solo número y status), para que funcione también sin el permiso de finanzas.
    supabase.rpc("contratos_para_transaccion", { p_unidad: unidad })
      .then(({ data }) => { if (vivo) setContratosCliente(data || []); });''')
rep('''  const nivelVisto = (p, u) => borrador[p.id]?.[u] ?? nivelDe(p, u);''','''  /* v3.133.0: permiso "Ver finanzas" (Dashboard, Contratos y Facturas). Lo aplica la base. */
  const guardarFinanzas = async (p, valor) => {
    setAviso(null); setGuardando(p.id);
    try {
      const { error } = await supabase.rpc("admin_guardar_finanzas", { p_usuario: String(p.id), p_valor: valor });
      if (error) throw error;
      setEditados((e) => ({ ...e, [p.id]: { ...(e[p.id] || {}), ve_finanzas: valor } }));
      setAviso({ tono: "teal", texto: `${p.nombre || p.email}: ${valor ? "ya puede ver" : "ya no ve"} Dashboard, Contratos y Facturas. Se aplica la próxima vez que recargue la página.` });
    } catch (err) {
      setAviso({ tono: "red", texto: "No se pudo guardar el permiso de finanzas: " + (err.message || err) });
    } finally { setGuardando(null); }
  };
  const nivelVisto = (p, u) => borrador[p.id]?.[u] ?? nivelDe(p, u);''')
rep('''              <th style={{ padding: "8px 10px" }} title="Transacciones que ve, por región de su zona. Vacío = todas.">Regiones</th>''','''              <th style={{ padding: "8px 10px" }} title="Transacciones que ve, por región de su zona. Vacío = todas.">Regiones</th>
              <th style={{ padding: "8px 10px", textAlign: "center" }} title="Puede ver Dashboard, Contratos y Facturas">Finanzas</th>''')
rep('''                        onChange={(v) => guardarRegiones(p, v)} />}
                </td>''','''                        onChange={(v) => guardarRegiones(p, v)} />}
                </td>
                <td style={{ padding: "8px 10px", textAlign: "center" }}>
                  {p.es_admin
                    ? <span style={{ fontSize: 11.5, color: T.textFaint }}>Sí (admin)</span>
                    : <input type="checkbox" checked={!!p.ve_finanzas} disabled={guardando === p.id}
                        title="Ver Dashboard, Contratos y Facturas" style={{ cursor: "pointer" }}
                        onChange={(e) => guardarFinanzas(p, e.target.checked)} />}
                </td>''')
rep('''        Regiones: un usuario con regiones elegidas solo ve (y solo puede capturar) transacciones cuya zona es de esas regiones; las que aún no tienen zona sí las ve. Los administradores ven todo.''','''        Regiones: un usuario con regiones elegidas solo ve (y solo puede capturar) transacciones cuya zona es de esas regiones; las que aún no tienen zona sí las ve. Los administradores ven todo.
        <br />Finanzas: sin esta casilla el usuario no ve Dashboard, Contratos ni Facturas (la base tampoco le entrega facturas ni contratos). Los administradores siempre los ven.''')
