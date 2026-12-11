rep('''            {t.es_mensual && <span title="Mensual: se clona al cierre de mes con 🔁 Clonar mensuales">🔁</span>}
            {ppd && (''','''            {t.es_mensual && <span title="Mensual: se clona al cierre de mes con 🔁 Clonar mensuales">🔁</span>}
            {carpetasDrive.get(t.id) && (
              <a href={carpetasDrive.get(t.id).carpeta_url} target="_blank" rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={`Carpeta en Drive ligada:\\n${carpetasDrive.get(t.id).ruta || ""}\\n(clic para abrirla)`}
                style={{ textDecoration: "none" }}>📁</a>
            )}
            {ppd && (''')
rep('''            {t.solicitud_id && <Pill tone="accent">SMI</Pill>}
            {carpetasDrive.get(t.id) && (
              <a href={carpetasDrive.get(t.id).carpeta_url} target="_blank" rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={`Carpeta en Drive ligada:\\n${carpetasDrive.get(t.id).ruta || ""}\\n(clic para abrirla)`}
                style={{ textDecoration: "none" }}>
                <Pill tone="teal">📁</Pill>
              </a>
            )}
          </span>''','''            {t.solicitud_id && <Pill tone="accent">SMI</Pill>}
          </span>''')
