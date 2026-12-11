rep('''function AdjuntosPanel({ entidad, entidadId, unidad, carpeta, onCambio }) {''','''function AdjuntosPanel({ entidad, entidadId, unidad, carpeta, onCambio, solicitud = null }) {''')
rep('''  useEffect(() => { cargar(); }, [entidad, entidadId]);''','''  useEffect(() => { cargar(); }, [entidad, entidadId]);
  /* v3.77.0: los archivos que llegaron con la SMI (formulario de solicitudes) se ven también
     en la transacción que nació de ella. Viven en la SMI: aquí solo se abren, no se duplican. */
  const [deSmi, setDeSmi] = useState([]);
  useEffect(() => {
    if (!solicitud?.id) { setDeSmi([]); return; }
    let vivo = true;
    (async () => {
      const qs = [supabase.from("adjuntos").select("*").eq("entidad", "solicitud").eq("entidad_id", solicitud.id).neq("estado", "por_borrar")];
      if (solicitud.conceptoId) qs.push(supabase.from("adjuntos").select("*").eq("entidad", "solicitud_concepto").eq("entidad_id", solicitud.conceptoId).neq("estado", "por_borrar"));
      const rs = await Promise.all(qs);
      if (vivo) setDeSmi(rs.flatMap((r) => r.data || []).sort((a, b) => String(a.subido_en).localeCompare(String(b.subido_en))));
    })();
    return () => { vivo = false; };
  }, [solicitud?.id, solicitud?.conceptoId]);''')
rep('''                  <AdjuntosPanel
                    entidad="transaccion"
                    entidadId={t.id}
                    unidad={t.unidad_detectada || unidad}
                    carpeta={t.id}
                    onCambio={cargarResumenAdj}
                  />''','''                  <AdjuntosPanel
                    entidad="transaccion"
                    entidadId={t.id}
                    unidad={t.unidad_detectada || unidad}
                    carpeta={t.id}
                    onCambio={cargarResumenAdj}
                    solicitud={t.solicitud_id ? { id: t.solicitud_id, conceptoId: t.solicitud_concepto_id || null, folio: t.smi || "" } : null}
                  />''')
rep('''          {enTransito} archivo(s) siguen en Supabase. Pasan a Drive en la siguiente corrida del proceso,
          que se ejecuta cada 15 minutos.
        </div>
      )}
      {error && <div style={{ marginTop: 12, fontSize: 12, color: T.red }}>{error}</div>}
    </Panel>''','''          {enTransito} archivo(s) siguen en Supabase. Pasan a Drive en la siguiente corrida del proceso,
          que se ejecuta cada 15 minutos.
        </div>
      )}
      {deSmi.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: T.text, marginBottom: 6 }}>
            De la solicitud {solicitud?.folio || "SMI"} <span style={{ fontWeight: 400, color: T.textFaint }}>· llegaron con la SMI; se administran desde Solicitudes</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 1, background: T.border, border: `1px solid ${T.border}`, borderRadius: 6, overflow: "hidden" }}>
            {deSmi.map((r) => (
              <div key={r.id} style={{ display: "flex", gap: 12, alignItems: "center", background: T.panel, padding: "10px 12px" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, color: T.text, wordBreak: "break-word" }}>{r.nombre}</div>
                  <div style={{ fontSize: 11, color: T.textFaint, marginTop: 2 }}>
                    {[etiquetaCategoria(r.categoria, "solicitud"), pesoLegible(r.tamano), formatFechaHora(r.subido_en)].filter(Boolean).join("  ·  ")}
                  </div>
                </div>
                <Pill>{r.estado === "en_drive" ? "En Drive" : r.estado === "en_transito" ? "En tránsito" : r.estado}</Pill>
                <Button type="button" variant="ghost" onClick={() => { setError(""); abrirAdjunto(r).catch((e) => setError(e.message || String(e))); }} style={{ padding: "4px 10px" }}>Abrir</Button>
              </div>
            ))}
          </div>
        </div>
      )}
      {error && <div style={{ marginTop: 12, fontSize: 12, color: T.red }}>{error}</div>}
    </Panel>''')
