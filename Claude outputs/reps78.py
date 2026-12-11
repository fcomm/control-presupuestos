rep('''  const [deSmi, setDeSmi] = useState([]);
  useEffect(() => {''','''  const [deSmi, setDeSmi] = useState([]);
  const [verSmi, setVerSmi] = useState(0);
  /* v3.78.0: un archivo de la SMI se puede pasar a la transacción con su tipo (p. ej. la factura
     que llegó como "Cotización o factura"). Se mueve, no se copia: deja de verse en la SMI y ya
     cuenta en las marcas de Adjuntos de la transacción. El archivo en Drive no cambia. */
  const pasarATransaccion = async (r, cat) => {
    if (!cat) return;
    const etq = etiquetaCategoria(cat, entidad);
    if (!confirm(`¿Pasar "${r.nombre}" a la transacción como ${etq}?\\n\\nDeja de verse en la solicitud ${solicitud?.folio || ""} y queda como adjunto de la transacción.`)) return;
    const { error: e } = await supabase.from("adjuntos").update({ entidad, entidad_id: entidadId, categoria: cat }).eq("id", r.id);
    if (e) { setError(e.message); return; }
    setVerSmi((v) => v + 1);
    await cargar();
    onCambio?.();
  };
  useEffect(() => {''')
rep('''  }, [solicitud?.id, solicitud?.conceptoId]);''','''  }, [solicitud?.id, solicitud?.conceptoId, verSmi]);''')
rep('''                <Pill>{r.estado === "en_drive" ? "En Drive" : r.estado === "en_transito" ? "En tránsito" : r.estado}</Pill>
                <Button type="button" variant="ghost" onClick={() => { setError(""); abrirAdjunto(r).catch((e) => setError(e.message || String(e))); }} style={{ padding: "4px 10px" }}>Abrir</Button>''','''                {esTransaccion && r.categoria !== "smi" && (
                  <Select value="" onChange={(e) => pasarATransaccion(r, e.target.value)} style={{ width: 210, fontSize: 12 }}
                    title="Pasa este archivo a la transacción con el tipo que elijas">
                    <option value="">Pasar a la transacción como…</option>
                    {categorias.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </Select>
                )}
                <Pill>{r.estado === "en_drive" ? "En Drive" : r.estado === "en_transito" ? "En tránsito" : r.estado}</Pill>
                <Button type="button" variant="ghost" onClick={() => { setError(""); abrirAdjunto(r).catch((e) => setError(e.message || String(e))); }} style={{ padding: "4px 10px" }}>Abrir</Button>''')
rep('''            De la solicitud {solicitud?.folio || "SMI"} <span style={{ fontWeight: 400, color: T.textFaint }}>· llegaron con la SMI; se administran desde Solicitudes</span>''','''            De la solicitud {solicitud?.folio || "SMI"} <span style={{ fontWeight: 400, color: T.textFaint }}>· llegaron con la SMI. Para que cuenten en la transacción, pásalos con su tipo.</span>''')
