comp = open('comp87.jsx', encoding='utf8').read()
rep('''function PegarTransaccionesPanel({''', comp + '''function PegarTransaccionesPanel({''')
rep('''  { id: "comprobantes", grupo: "Importar", label: "Pagos Desde PDF",     corto: "PDF" },''','''  { id: "comprobantes", grupo: "Importar", label: "Pagos Desde PDF",     corto: "PDF" },
  { id: "completar",    grupo: "Importar", label: "Completar borradores", corto: "CB" },''')
rep('''            {seccionIo === "envios-sem" && <EnviosRevisionesPanel unidad={unidad} vista="semanal" />}''','''            {seccionIo === "completar" && (
              <CompletarBorradoresPanel unidad={unidad} partidas={partidas} proveedores={proveedoresApi.rows}
                cuentas={cuentasApi.rows} transacciones={transUnidad} transaccionesApi={transaccionesApi} />
            )}
            {seccionIo === "envios-sem" && <EnviosRevisionesPanel unidad={unidad} vista="semanal" />}''')
