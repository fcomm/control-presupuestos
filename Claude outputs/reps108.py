rep('''  /* Consume el dato precargado que llega desde "Crear transacción" en la
     fila de una partida.''','''  /* v3.108.0: crea varias transacciones (borradores) desde las carpetas de un día: cada una se
     liga a su carpeta y registra como adjuntos la compra y la factura que ya están ahí. */
  const crearVariasDesdeCarpetas = async (items, alAvanzar) => {
    const res = new Array(items.length);
    let hechas = 0, i = 0;
    const una = async (it) => {
      try {
        const rest = camposEditablesTransaccion({ ...blank, ...it.seed });
        rest.partida_id = it.seed.partida_id || null;
        rest.proveedor_id = rest.proveedor_id || null;
        rest.cuenta_id = rest.cuenta_id || null;
        rest.contrato_id = rest.contrato_id || null;
        rest.fecha_pago = null; rest.tipo_cambio = null;
        rest.importe = Number(rest.importe) || 0;
        const creada = await insertTransaccionBorrador(transaccionesApi, rest);
        let aviso = "";
        try {
          await invocarDrive({ accion: "ligar", transaccion_id: creada.id, carpeta: it.carpetaId, copiar: false });
          for (const a of it.adjuntos || []) {
            const { error } = await supabase.from("adjuntos").insert({
              id: crypto.randomUUID(), entidad: "transaccion", entidad_id: creada.id, categoria: a.cat, nombre: a.f.nombre, mime: a.f.mime || null,
              tamano: a.f.tamano || null, drive_file_id: a.f.id, drive_link: a.f.url || null, estado: "en_drive",
              vinculado_drive: true, verificado_en: new Date().toISOString(),
            });
            if (error) throw new Error(`${a.f.nombre}: ${error.message}`);
          }
        } catch (e) { aviso = `${rest.proveedor || ""} ${money(rest.importe, rest.moneda)}: se creó, pero ${e.message || e}`; }
        return { clave: it.clave, ok: true, id: creada.id, aviso };
      } catch (e) {
        return { clave: it.clave, ok: false, error: `${it.seed.proveedor || ""} ${it.seed.folio_compra_sae || ""}: ${e.message || e}` };
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
      while (i < items.length) { const k = i++; res[k] = await una(items[k]); alAvanzar?.(++hechas, items.length); }
    }));
    return res;
  };
  /* Consume el dato precargado que llega desde "Crear transacción" en la
     fila de una partida.''')
rep('''onCrearTransaccion={crearDesdeCarpeta} />
            )}''','''onCrearTransaccion={crearDesdeCarpeta} onCrearVarias={crearVariasDesdeCarpetas} />
            )}''')
