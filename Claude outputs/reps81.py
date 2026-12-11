rep('''async function borrarAdjunto(r) {''','''async function borrarAdjunto(r) {
  /* v3.81.0: un adjunto reconocido en la carpeta ligada solo se desvincula: el archivo es de
     la carpeta (lo subió otra persona) y no debe ir a la papelera de Drive. */
  if (r.vinculado_drive) {
    const { error } = await supabase.from("adjuntos").delete().eq("id", r.id);
    if (error) throw error;
    return;
  }''')
rep('''  const eliminar = async (r) => {
    if (!confirm(r.drive_file_id''','''  const eliminar = async (r) => {
    if (!confirm(r.vinculado_drive
      ? `¿Quitar "${r.nombre}" de los adjuntos?\\n\\nSolo deja de contar en la transacción: el archivo sigue en su carpeta de Drive.`
      : r.drive_file_id''')
rep('''  useEffect(() => { cargar(); }, [entidad, entidadId]);
  /* v3.77.0''','''  useEffect(() => { cargar(); }, [entidad, entidadId]);
  /* v3.81.0: al reconocer archivos de la carpeta ligada, la lista se refresca sola. */
  useEffect(() => {
    const f = (e) => { if (!e.detail?.transaccionId || e.detail.transaccionId === entidadId) { cargar(); onCambio?.(); } };
    window.addEventListener("adjuntos-cambiaron", f);
    return () => window.removeEventListener("adjuntos-cambiaron", f);
  }, [entidad, entidadId]);
  /* v3.77.0''')
rep('''            await invocarDrive({ accion: "ligar", transaccion_id: creada.id, carpeta: carpetaPend.id, copiar: false });
            carpetaPend.alLigar?.();''','''            await invocarDrive({ accion: "ligar", transaccion_id: creada.id, carpeta: carpetaPend.id, copiar: false });
            carpetaPend.alLigar?.({ ...rest, ...creada, id: creada.id });''')
