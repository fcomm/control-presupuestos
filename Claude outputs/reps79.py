rep('''    setErrorResumenAdj("");
    setResumenAdj(mapa);
  };''','''    setErrorResumenAdj("");
    setResumenAdj(mapa);
    /* v3.79.0: qué transacciones ya tienen carpeta en Drive ligada (para el ícono 📁). */
    const carp = new Map();
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await supabase.from("drive_prog_carpetas")
        .select("transaccion_id, carpeta_url, ruta").order("transaccion_id").range(desde, desde + 999);
      if (error) break;
      (data || []).forEach((r) => carp.set(r.transaccion_id, r));
      if (!data || data.length < 1000) break;
    }
    setCarpetasDrive(carp);
  };
  const [carpetasDrive, setCarpetasDrive] = useState(new Map());''')
rep('''            {a?.otros > 0 && <Pill tone="dim">+{a.otros}</Pill>}
            {t.solicitud_id && <Pill tone="accent">SMI</Pill>}
          </span>''','''            {a?.otros > 0 && <Pill tone="dim">+{a.otros}</Pill>}
            {t.solicitud_id && <Pill tone="accent">SMI</Pill>}
            {carpetasDrive.get(t.id) && (
              <a href={carpetasDrive.get(t.id).carpeta_url} target="_blank" rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={`Carpeta en Drive ligada:\\n${carpetasDrive.get(t.id).ruta || ""}\\n(clic para abrirla)`}
                style={{ textDecoration: "none" }}>
                <Pill tone="teal">📁</Pill>
              </a>
            )}
          </span>''')
