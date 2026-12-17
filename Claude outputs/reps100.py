rep('''const sinResumenGrupo = () => null;''','''const sinResumenGrupo = () => null;

/* v3.100.0: Excel de una tabla de Vehículos tal como se ve: mismos filtros, columnas visibles y
   orden. Si está agrupada, las columnas del agrupamiento van primero y las filas quedan
   ordenadas por grupo, para filtrar o hacer subtotales en Excel. */
async function exportarExcelVehiculos({ titulo, archivo, columnas, filas, grupos = [], etiquetasGrupo = {}, valorGrupo = (r, k) => r[k] }) {
  await esperarLibrerias();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(titulo.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  const cols = [
    ...grupos.map((g) => ({ header: etiquetasGrupo[g.field] || g.field, valor: (r) => valorGrupo(r, g.field), ancho: 18 })),
    ...columnas,
  ];
  ws.columns = cols.map((c) => ({ header: c.header, width: c.ancho || 16, style: c.numFmt ? { numFmt: c.numFmt } : {} }));
  ws.getRow(1).font = { bold: true };
  let lista = filas;
  if (grupos.length) {
    const llave = (r) => grupos.map((g) => String(valorGrupo(r, g.field) ?? "")).map((x) => x || "\\uffff");
    lista = [...filas].map((r, i) => ({ r, i, k: llave(r) })).sort((a, b) => {
      for (let j = 0; j < grupos.length; j++) {
        const c = a.k[j].localeCompare(b.k[j], "es", { numeric: true }) * (grupos[j].dir === "desc" ? -1 : 1);
        if (c) return c;
      }
      return a.i - b.i;
    }).map((x) => x.r);
  }
  lista.forEach((r) => ws.addRow(cols.map((c) => { const v = c.valor(r); return v === undefined || v === "" ? null : v; })));
  if (lista.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  const buf = await wb.xlsx.writeBuffer();
  descargarBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), archivo);
}''')
# ----- Flotilla
rep('''        {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoVeh)))}>Contraer todo</Button>}
        <ColumnVisibilityControl columns={COLUMNAS_VEHICULOS} hidden={hidden} onToggle={toggle} onShowAll={showAll} />''','''        {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoVeh)))}>Contraer todo</Button>}
        <ColumnVisibilityControl columns={COLUMNAS_VEHICULOS} hidden={hidden} onToggle={toggle} onShowAll={showAll} />
        <Button variant="ghost" disabled={!filas.length} onClick={() => {
          const smiAbiertas = (v) => (smiPorVehiculo[v.id] || []).filter((m) => m.estatus === "Solicitado" || m.estatus === "En proceso").length;
          const valor = (v, k) => (k === "proyectos" ? (v.proyectos || []).join(", ") : k === "responsables" ? (v.responsables || []).join(", ")
            : k === "ubicacion" ? nombreUbic(v.ubicacion) || "" : k === "smi" ? smiAbiertas(v) : v[k]);
          exportarExcelVehiculos({
            titulo: "Flotilla", archivo: `Flotilla ${hoyLocalISO()}.xlsx`, filas,
            columnas: visible.map((c) => ({ header: c.label, valor: (v) => valor(v, c.key), ancho: c.key === "notas" ? 40 : c.key === "vin" ? 22 : 15 })),
            grupos: groupBys, etiquetasGrupo: Object.fromEntries(VEH_GRUPOS.map((o) => [o.value, o.label])),
            valorGrupo: (v, k) => (k === "_ubic" ? nombreUbic(v.ubicacion) || "" : k === "_proyectos" ? (v.proyectos || []).join(", ") : v[k]),
          }).catch((e) => alert("No se pudo exportar: " + (e.message || e)));
        }}>Exportar Excel</Button>''')
# ----- Mantenimientos
rep('''        {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoMtto)))}>Contraer todo</Button>}
        <Button onClick={() => setEditando({})}>Nueva SMI</Button>''','''        {groupBys.length > 0 && <Button variant="ghost" onClick={() => setCollapsed(new Set(collectGroupPaths(agrupadoMtto)))}>Contraer todo</Button>}
        <Button variant="ghost" disabled={!filas.length} onClick={() => {
          const veh = (m) => porId[m.vehiculo_id] || {};
          exportarExcelVehiculos({
            titulo: "Mantenimientos", archivo: `Mantenimientos vehiculos ${hoyLocalISO()}.xlsx`, filas,
            columnas: [
              { header: "Folio", valor: (m) => m.folio, ancho: 14 },
              { header: "Vehículo", valor: (m) => veh(m).no_economico, ancho: 13 },
              { header: "Compañía", valor: (m) => veh(m).compania, ancho: 10 },
              { header: "Zona", valor: (m) => m.zona, ancho: 14 },
              { header: "Año", valor: (m) => m.anio, ancho: 7 },
              { header: "Fecha", valor: (m) => m.fecha, ancho: 12 },
              { header: "Tipo", valor: (m) => m.tipo_mtto, ancho: 14 },
              { header: "Estatus", valor: (m) => m.estatus, ancho: 12 },
              { header: "Descripción", valor: (m) => m.descripcion, ancho: 45 },
              { header: "Proveedor", valor: (m) => m.proveedor, ancho: 28 },
              { header: "Costo", valor: (m) => (m.costo != null ? Number(m.costo) : null), ancho: 14, numFmt: '"$"#,##0.00' },
              { header: "Moneda", valor: (m) => m.moneda || "MXP", ancho: 8 },
              { header: "Notas", valor: (m) => m.notas, ancho: 30 },
            ],
            grupos: groupBys, etiquetasGrupo: Object.fromEntries(MTTO_GRUPOS.map((o) => [o.value, o.label])),
            valorGrupo: (m, k) => (k === "_eco" ? veh(m).no_economico : k === "_cia" ? veh(m).compania : m[k]),
          }).catch((e) => alert("No se pudo exportar: " + (e.message || e)));
        }}>Exportar Excel</Button>
        <Button onClick={() => setEditando({})}>Nueva SMI</Button>''')
