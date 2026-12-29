rep('''const COLUMNAS_REPORTE = [''','''/* v3.139.0: en el selector del Reporte de Pagos todas las columnas se pueden quitar o poner
   (antes 10 eran "siempre"); la selección se recuerda en este navegador. */
const COLUMNAS_EXCEL_LIBRES = COLUMNAS_EXCEL.map(({ fija, ...c }) => c);

const COLUMNAS_REPORTE = [''')
rep('''  const excelVis = useVisibilidadColumnas("colv-reporte-excel", COLUMNAS_EXCEL);''','''  const excelVis = useVisibilidadColumnas("colv-reporte-excel", COLUMNAS_EXCEL_LIBRES);''')
rep('''            <ColumnVisibilityControl
              columns={COLUMNAS_EXCEL}''','''            <ColumnVisibilityControl
              columns={COLUMNAS_EXCEL_LIBRES}''')
