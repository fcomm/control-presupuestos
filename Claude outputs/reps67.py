rep('''import { CarpetaDrivePanel, sincronizarCarpetas, companiasConDrive, EscaneoDrivePanel } from "./modulos/CarpetaDrive";''',
'''import { CarpetaDrivePanel, sincronizarCarpetas, companiasConDrive, EscaneoDrivePanel, invocarDrive } from "./modulos/CarpetaDrive";''')
rep('''  const openNew = () => { setForm({ ...blank, partida_id: partidasUnidad[0]?.id || "" }); setEditId(null); setNotaPrivada(""); setModalOpen(true); };
  /* Consume el dato precargado''','''  const openNew = () => { carpetaPendienteRef.current = null; setForm({ ...blank, partida_id: partidasUnidad[0]?.id || "" }); setEditId(null); setNotaPrivada(""); setModalOpen(true); };
  /* v3.67.0: Nueva transacción prellenada desde una carpeta de Drive (compra de
     Aspel). Al guardarla, la carpeta se liga sola (sin copiar: los archivos ya están ahí). */
  const carpetaPendienteRef = useRef(null);
  const crearDesdeCarpeta = (seed, carpeta, alLigar) => {
    carpetaPendienteRef.current = { ...carpeta, alLigar };
    setForm({ ...blank, ...seed });
    setEditId(null);
    setNotaPrivada("");
    setModalOpen(true);
  };
  /* Consume el dato precargado''')
rep('''        const creada = await insertTransaccionBorrador(transaccionesApi, rest);
        transaccionId = creada.id;''','''        const creada = await insertTransaccionBorrador(transaccionesApi, rest);
        transaccionId = creada.id;
        const carpetaPend = carpetaPendienteRef.current;
        carpetaPendienteRef.current = null;
        if (carpetaPend?.id) {
          try {
            await invocarDrive({ accion: "ligar", transaccion_id: creada.id, carpeta: carpetaPend.id, copiar: false });
            carpetaPend.alLigar?.();
          } catch (eLiga) {
            alert(`La transacción se creó, pero no se pudo ligar la carpeta "${carpetaPend.nombre}": ${eLiga.message || eLiga}\\n\\nLígala desde el detalle de la transacción o desde Carpetas en Drive.`);
          }
        }''')
rep('''  const closeModal = () => { setModalOpen(false); setEditId(null); setForm({ ...blank, partida_id: partidasUnidad[0]?.id || "" }); setNotaPrivada(""); };''','''  const closeModal = () => { carpetaPendienteRef.current = null; setModalOpen(false); setEditId(null); setForm({ ...blank, partida_id: partidasUnidad[0]?.id || "" }); setNotaPrivada(""); };''')
rep('''<EscaneoDrivePanel unidad={unidad} transacciones={transUnidad} proveedores={proveedoresApi.rows} gruposZona={gruposZona} />''',
'''<EscaneoDrivePanel unidad={unidad} transacciones={transUnidad} proveedores={proveedoresApi.rows} gruposZona={gruposZona} onCrearTransaccion={crearDesdeCarpeta} />''')
