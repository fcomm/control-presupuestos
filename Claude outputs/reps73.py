rep('''  if (!toks.some((t) => /^Detalle de Pago$/i.test(t))) return [];
  const impTxt = valorCP(toks, "Importe");''','''  /* v3.73.0: "Detalle de operación" (consulta del Historial de BancaNet, p. ej. un Pago de
     Servicios): no trae beneficiario ni cuenta destino; el beneficiario se toma del nombre
     del archivo al leerlo (ver leerComprobantesPDF). Las etiquetas se leen por posición:
     son genéricas ("Cuenta", "Nombre", "Fecha") y no deben afectar a los otros formatos. */
  if (toks.some((t) => /^Detalle de operaci[oó]n$/i.test(t))) {
    const tras = (re) => { const i = toks.findIndex((t) => re.test(sinAcentosCP(t))); return i >= 0 ? toks[i + 1] || null : null; };
    const importeOp = importeCP(tras(/^Importe$/i));
    if (!importeOp) return [];
    const est = String(tras(/^Estatus$/i) || "").replace(/^Aplicado$/i, "Aplicada").replace(/^Aceptado$/i, "Aceptada");
    return [{ ...base, formato: "operacion", estatus: est || null,
      autorizacion: (String(tras(/^Numero de Autorizacion$/i) || "").match(/\\d+/) || [])[0] || null,
      importe: importeOp, moneda: monedaCP(tras(/^Moneda$/i)),
      cuenta_destino: null, banco_destino: null, beneficiario: null,
      concepto: tras(/^Nombre de la operacion$/i), referencia: null,
      fecha: fechaDmaCP(tras(/^Fecha de solicitud$/i)) || fechaOp }];
  }

  if (!toks.some((t) => /^Detalle de Pago$/i.test(t))) return [];
  const impTxt = valorCP(toks, "Importe");''')
rep('''    for (const p of pagosDePaginaCP(toks)) {
      if (!p.fecha) p.fecha = fechaPrev;''','''    for (const p of pagosDePaginaCP(toks)) {
      if (!p.fecha) p.fecha = fechaPrev;
      // "Detalle de operación" no dice a quién se pagó: se toma del nombre del archivo
      // ("RADIOMOVIL_DIPSA_SA_DE_17_010.20.pdf" → "RADIOMOVIL DIPSA SA DE").
      if (!p.beneficiario && p.formato === "operacion") {
        const n = String(archivo.name || "").replace(/\\.pdf$/i, "").replace(/[_]+/g, " ")
          .replace(/\\s*\\d[\\d ,]*\\.\\d{2}\\s*$/, "").replace(/\\s+/g, " ").trim();
        if (/[A-Za-z]{3}/.test(n)) p.beneficiario = n;
      }''')
