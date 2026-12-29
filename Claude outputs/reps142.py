rep('''  { id: "correos", label: "Correos" },
  { id: "usuarios", label: "Usuarios", soloAdmin: true },
];''','''  { id: "correos", label: "Correos" },
  { id: "configuracion", label: "Configuración" },
  { id: "usuarios", label: "Usuarios", soloAdmin: true },
];

/* v3.140.0: Configuración de la compañía. Por ahora, los valores con que arranca una
   transacción nueva (forma y método de pago). Se guardan en solicitudes_parametros. */
const DEF_FORMA_PAGO_TX = "03", DEF_METODO_PAGO_TX = "PPD";
function useDefaultsTransaccion(unidad) {
  const [defs, setDefs] = useState({ forma_pago: DEF_FORMA_PAGO_TX, metodo_pago: DEF_METODO_PAGO_TX });
  useEffect(() => {
    let vivo = true;
    supabase.from("solicitudes_parametros").select("tx_forma_pago_default, tx_metodo_pago_default").eq("unidad", unidad).maybeSingle()
      .then(({ data }) => {
        if (!vivo) return;
        setDefs({ forma_pago: data?.tx_forma_pago_default || DEF_FORMA_PAGO_TX, metodo_pago: data?.tx_metodo_pago_default || DEF_METODO_PAGO_TX });
      });
    return () => { vivo = false; };
  }, [unidad]);
  return defs;
}

function ConfiguracionPanel({ unidad, soloLectura = false }) {
  const [vals, setVals] = useState(null);
  const [orig, setOrig] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null);
  useEffect(() => {
    let vivo = true;
    setVals(null); setAviso(null);
    supabase.from("solicitudes_parametros").select("tx_forma_pago_default, tx_metodo_pago_default").eq("unidad", unidad).maybeSingle()
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) { setAviso({ tono: "red", texto: error.message }); setVals({ forma: DEF_FORMA_PAGO_TX, metodo: DEF_METODO_PAGO_TX }); return; }
        const v = { forma: data?.tx_forma_pago_default || DEF_FORMA_PAGO_TX, metodo: data?.tx_metodo_pago_default || DEF_METODO_PAGO_TX };
        setVals(v); setOrig(v);
      });
    return () => { vivo = false; };
  }, [unidad]);
  const cambiado = vals && orig && (vals.forma !== orig.forma || vals.metodo !== orig.metodo);
  const guardar = async () => {
    setGuardando(true); setAviso(null);
    try {
      const fila = { unidad, tx_forma_pago_default: vals.forma, tx_metodo_pago_default: vals.metodo };
      const { data: existe } = await supabase.from("solicitudes_parametros").select("unidad").eq("unidad", unidad).maybeSingle();
      const { error } = existe
        ? await supabase.from("solicitudes_parametros").update(fila).eq("unidad", unidad)
        : await supabase.from("solicitudes_parametros").insert(fila);
      if (error) throw error;
      setOrig(vals);
      setAviso({ tono: "teal", texto: `Guardado. Las transacciones nuevas de ${unidad} arrancan con estos valores (al recargar la página).` });
    } catch (e) {
      setAviso({ tono: "red", texto: "No se pudo guardar: " + (e.message || e) });
    } finally { setGuardando(false); }
  };
  return (
    <Panel title={`Configuración — ${unidad}`} subtitle="Valores de la compañía que usa la app. Se cambian aquí y aplican a todos los usuarios.">
      {!vals ? <div style={{ fontSize: 12.5, color: T.textFaint }}>Cargando…</div> : (
        <div style={{ display: "grid", gap: 14, maxWidth: 620 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.06em" }}>Transacciones nuevas</div>
          <div style={{ fontSize: 12, color: T.textDim, marginTop: -8 }}>Con qué valores arranca una transacción nueva. Se pueden cambiar en cada transacción como siempre.</div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Field label="Forma de pago por default" style={{ flex: "1 1 280px" }}>
              <Select value={vals.forma} disabled={soloLectura} onChange={(e) => setVals({ ...vals, forma: e.target.value })}>
                {FORMAS_PAGO.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </Select>
            </Field>
            <Field label="Método de pago por default" style={{ flex: "1 1 280px" }}>
              <Select value={vals.metodo} disabled={soloLectura} onChange={(e) => setVals({ ...vals, metodo: e.target.value })}>
                {METODOS_PAGO.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
            </Field>
          </div>
          {!soloLectura && (
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <Button disabled={!cambiado || guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Button>
              {cambiado && <Button variant="ghost" disabled={guardando} onClick={() => setVals(orig)}>Descartar</Button>}
            </div>
          )}
          {aviso && <div style={{ fontSize: 12.5, color: aviso.tono === "red" ? T.red : T.teal }}>{aviso.texto}</div>}
        </div>
      )}
    </Panel>
  );
}''')
rep('''      {sub === "correos" && <CorreosConfigPanel unidad={unidad} esAdmin={esAdmin} />}''','''      {sub === "correos" && <CorreosConfigPanel unidad={unidad} esAdmin={esAdmin} />}
      {sub === "configuracion" && <ConfiguracionPanel unidad={unidad} />}''')
rep('''    forma_pago: "03", metodo_pago: "PPD",
    referencia_pago: "", categoria: "",''','''    // v3.140.0: el default sale de Catálogo › Configuración (antes fijo 03 / PPD).
    forma_pago: defsTx.forma_pago, metodo_pago: defsTx.metodo_pago,
    referencia_pago: "", categoria: "",''')
rep('''  const proveedoresUnidad = proveedoresApi.rows.filter((p) => p.unidad === unidad);
  const blank = {
    partida_id: partidasUnidad[0]?.id || "", unidad_detectada: unidad,''','''  const proveedoresUnidad = proveedoresApi.rows.filter((p) => p.unidad === unidad);
  const defsTx = useDefaultsTransaccion(unidad);
  const blank = {
    partida_id: partidasUnidad[0]?.id || "", unidad_detectada: unidad,''')
