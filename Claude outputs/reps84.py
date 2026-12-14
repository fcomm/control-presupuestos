rep('''        {archivos.length > 0 && !trabajando && <Button variant="ghost" onClick={() => setArchivos([])}>Quitar todos</Button>}
        {trabajando && <span style={{ fontSize: 12, color: T.textDim }}>{trabajando}</span>}''','''        {archivos.length > 0 && !trabajando && <Button variant="ghost" onClick={() => setArchivos([])}>Quitar todos</Button>}
        {!archivos.length && !trabajando && (
          <Button variant="ghost" onClick={pendientesADrive}
            title="Copia a la carpeta de Drive de cada transacción los comprobantes ya cargados que todavía no están en ella">
            Pasar pendientes a Drive
          </Button>
        )}
        {trabajando && <span style={{ fontSize: 12, color: T.textDim }}>{trabajando}</span>}''')
rep('''  const leerYReconocer = async () => {
    if (!archivos.length) return;''','''  /* Comprobantes ya cargados (de esta compañía) que no llegaron a la carpeta de Drive. */
  const pendientesADrive = async () => {
    setAviso(null); setTrabajando("Buscando comprobantes pendientes…");
    try {
      const { data, error } = await supabase.from("comprobantes_pago").select("transaccion_id, adjunto_id").eq("unidad", unidad).not("adjunto_id", "is", null);
      if (error) throw error;
      const adjIds = (data || []).map((x) => x.adjunto_id);
      const copiados = new Set();
      for (let i = 0; i < adjIds.length; i += 200) {
        const { data: c } = await supabase.from("drive_prog_archivos").select("adjunto_id").in("adjunto_id", adjIds.slice(i, i + 200));
        (c || []).forEach((x) => copiados.add(x.adjunto_id));
      }
      const txIds = (data || []).filter((x) => !copiados.has(x.adjunto_id)).map((x) => x.transaccion_id);
      if (!txIds.length) { setAviso({ tono: "teal", texto: "Todos los comprobantes cargados ya están en su carpeta de Drive." }); return; }
      const txt = await pasarADrive(txIds);
      setAviso({ tono: /problema/.test(txt) ? "red" : "teal", texto: `Comprobantes pendientes:${txt}` });
    } catch (e) {
      setAviso({ tono: "red", texto: `No se pudo: ${e.message || e}` });
    } finally { setTrabajando(null); }
  };

  const leerYReconocer = async () => {
    if (!archivos.length) return;''')
