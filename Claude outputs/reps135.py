rep('''<FacturasTab unidad={unidad} soloLectura={soloLectura}
            proyectos={proyectosApi.rows.filter((p) => p.unidad === unidad || !p.unidad).map((p) => p.nombre).sort()} />}''','''<FacturasTab unidad={unidad} soloLectura={soloLectura}
            proyectos={proyectosApi.rows.filter((p) => p.unidad === unidad || !p.unidad).map((p) => p.nombre).sort()}
            proyectosCat={proyectosApi.rows} />}''')
rep('''function FacturasTab({ unidad, proyectos = [], soloLectura = false }) {
  const api = useCollection("facturas_emitidas", "fecha_emision", { withAudit: true });
  const proyCatApi = useCollection("proyectos", "nombre");''','''function FacturasTab({ unidad, proyectos = [], proyectosCat = [], soloLectura = false }) {
  const api = useCollection("facturas_emitidas", "fecha_emision", { withAudit: true });
  /* v3.134.1: el catálogo de proyectos llega por props. Abrir otra suscripción a "proyectos"
     chocaba con la de la app ("cannot add postgres_changes callbacks … after subscribe()"). */
  const proyCatApi = { rows: proyectosCat };''')
