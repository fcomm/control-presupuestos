global body
# ---- Flotilla
rep('''  const [groupBys, setGroupBys] = usePrefState("pref-veh-groupbys", [], sanearGroupBys(VEH_GRUPOS));''','''  const [groupBys, setGroupBys] = usePrefState("pref-veh-groupbys", [], sanearGroupBys(VEH_GRUPOS));
  const colWidthsVeh = useColumnWidths("colw-vehiculos", 130);''')
a = body.index('''          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 34 }}></th>''')
seg_old = '''          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 34 }}></th>
                <th style={{ ...thStyle, width: 40 }}>#</th>
                {visible.map((c) => (
                  <SortableTh key={c.key} label={c.label} sortKey={c.key} sort={sort} setSort={setSort} />
                ))}'''
seg_new = '''          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, tableLayout: "fixed",
                          minWidth: 34 + 40 + 76 + visible.reduce((s, c) => s + colWidthsVeh.getWidth(c.key), 0) }}>
            <colgroup>
              <col style={{ width: 34 }} /><col style={{ width: 40 }} />
              {visible.map((c) => <col key={c.key} style={{ width: colWidthsVeh.getWidth(c.key) }} />)}
              <col style={{ width: 76 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 34 }}></th>
                <th style={{ ...thStyle, width: 40 }}>#</th>
                {visible.map((c) => (
                  <SortableTh key={c.key} label={c.label} sortKey={c.key} sort={sort} setSort={setSort}
                    width={colWidthsVeh.getWidth(c.key)} onResizeStart={(e) => colWidthsVeh.startResize(c.key, e)} />
                ))}'''
rep(seg_old, seg_new)
# ---- Mantenimientos
rep('''  const [groupBys, setGroupBys] = usePrefState("pref-veh-mtto-groupbys", [], sanearGroupBys(MTTO_GRUPOS));''','''  const [groupBys, setGroupBys] = usePrefState("pref-veh-mtto-groupbys", [], sanearGroupBys(MTTO_GRUPOS));
  const colWidthsMtto = useColumnWidths("colw-veh-mtto", 120);
  const COLS_MTTO_TABLA = [["Folio", "folio"], ["Vehículo", "vehiculo"], ["Compañía", "compania"], ["Zona", "zona"], ["Año", "anio"], ["Fecha", "fecha"],
    ["Tipo", "tipo_mtto"], ["Estatus", "estatus"], ["Descripción", "descripcion"], ["Proveedor", "proveedor"], ["Costo", "costo"]];''')
rep('''          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 40 }}>#</th>
                <SortableTh label="Folio" sortKey="folio" sort={sort} setSort={setSort} />
                <SortableTh label="Vehículo" sortKey="vehiculo" sort={sort} setSort={setSort} />
                <SortableTh label="Compañía" sortKey="compania" sort={sort} setSort={setSort} />
                <SortableTh label="Zona" sortKey="zona" sort={sort} setSort={setSort} />
                <SortableTh label="Año" sortKey="anio" sort={sort} setSort={setSort} />
                <SortableTh label="Fecha" sortKey="fecha" sort={sort} setSort={setSort} />
                <SortableTh label="Tipo" sortKey="tipo_mtto" sort={sort} setSort={setSort} />
                <SortableTh label="Estatus" sortKey="estatus" sort={sort} setSort={setSort} />
                <SortableTh label="Descripción" sortKey="descripcion" sort={sort} setSort={setSort} />
                <SortableTh label="Proveedor" sortKey="proveedor" sort={sort} setSort={setSort} />
                <SortableTh label="Costo" sortKey="costo" sort={sort} setSort={setSort} sumLabel={totales} />''','''          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, tableLayout: "fixed",
                          minWidth: 40 + 76 + COLS_MTTO_TABLA.reduce((s, [, k]) => s + colWidthsMtto.getWidth(k), 0) }}>
            <colgroup>
              <col style={{ width: 40 }} />
              {COLS_MTTO_TABLA.map(([, k]) => <col key={k} style={{ width: colWidthsMtto.getWidth(k) }} />)}
              <col style={{ width: 76 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 40 }}>#</th>
                {COLS_MTTO_TABLA.map(([label, k]) => (
                  <SortableTh key={k} label={label} sortKey={k} sort={sort} setSort={setSort}
                    sumLabel={k === "costo" ? totales : undefined}
                    width={colWidthsMtto.getWidth(k)} onResizeStart={(e) => colWidthsMtto.startResize(k, e)} />
                ))}''')
rep('''          agrupacion={{ GroupByControl, agruparRows, buildGroupedTrs, collectGroupPaths }} />''','''          agrupacion={{ GroupByControl, agruparRows, buildGroupedTrs, collectGroupPaths }} SortableTh={SortableTh} useColumnWidths={useColumnWidths} />''')
