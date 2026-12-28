rep('''    if (actual.drive_link) { ir(actual.drive_link); return actual; }
    if (!actual.storage_path) throw new Error("Este adjunto no tiene archivo ni enlace.");''','''    /* v3.137.0: un comprobante de pago que ya está en Drive se abre a través de la app (la función
       lo baja con la cuenta de la compañía), así quien no tiene acceso a la carpeta de Drive puede
       verlo sin que se le comparta la carpeta. */
    if (actual.categoria === "comprobante" && actual.drive_file_id && actual.entidad === "transaccion") {
      const r = await invocarDrive({ accion: "abrir_adjunto", adjunto_id: actual.id });
      const bin = atob(r.base64 || "");
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: r.mime || "application/pdf" }));
      ir(url);
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
      return actual;
    }
    if (actual.drive_link) { ir(actual.drive_link); return actual; }
    if (!actual.storage_path) throw new Error("Este adjunto no tiene archivo ni enlace.");''')
