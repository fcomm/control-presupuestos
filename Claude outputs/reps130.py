rep('''    const est = String(tras(/^Estatus$/i) || "").replace(/^Aplicado$/i, "Aplicada").replace(/^Aceptado$/i, "Aceptada");
    return [{ ...base, razon_social: tras(/^Razon Social$/i) || base.razon_social, formato: "operacion", estatus: est || null,
      autorizacion: (String(tras(/^Numero de Autorizacion$/i) || "").match(/\\d+/) || [])[0] || null,
      importe: importeOp, moneda: monedaCP(tras(/^Moneda$/i)),
      cuenta_destino: null, banco_destino: null, beneficiario: null,
      concepto: tras(/^Nombre de la operacion$/i), referencia: null,
      fecha: fechaDmaCP(tras(/^Fecha de solicitud$/i)) || fechaOp }];''','''    const est = String(tras(/^Estatus$/i) || "").replace(/^Aplicado$/i, "Aplicada").replace(/^Aceptado$/i, "Aceptada");
    /* v3.130.0: el mismo "Detalle de operación" de un Pago Interbancario (SPEI) sí trae la cuenta
       destino (CLABE), el nombre del beneficiario y el concepto: se leen del texto corrido, porque
       sus etiquetas vienen en columnas ("Cuenta Beneficiaria / Cargo  0128…  7245771"). */
    const plano = sinAcentosCP(texto);
    const ctaDest = (plano.match(/Cuenta Beneficiaria\\s*\\/\\s*Cargo\\s+(\\d{10,18})\\b/i) || [])[1] || null;
    const benefOp = ((plano.match(/Nombre del Beneficiario\\s+(.+?)\\s*(?:\\(Dato no|Informacion de liga|\\*La consulta|$)/i) || [])[1] || "")
      .replace(/[,/]+/g, " ").replace(/\\s+/g, " ").trim() || null;
    const conceptoOp = ((plano.match(/Concepto del Pago\\s+(.+?)\\s*(?:Nombre del Beneficiario|Informacion de liga|$)/i) || [])[1] || "").trim() || null;
    const bancoOp = ((plano.match(/Institucion Beneficiaria\\s*\\/\\s*Emisora\\s+(.+?)\\s*(?:Fecha y hora|Datos adicionales|$)/i) || [])[1] || "").trim() || null;
    return [{ ...base, razon_social: tras(/^Razon Social$/i) || base.razon_social, formato: "operacion", estatus: est || null,
      autorizacion: (String(tras(/^Numero de Autorizacion$/i) || "").match(/\\d+/) || [])[0] || null,
      importe: importeOp, moneda: monedaCP(tras(/^Moneda$/i)),
      cuenta_destino: ctaDest, banco_destino: bancoOp, beneficiario: benefOp,
      concepto: conceptoOp || tras(/^Nombre de la operacion$/i), referencia: (plano.match(/Referencia Numerica\\s+(\\d+)/i) || [])[1] || null,
      fecha: fechaDmaCP(tras(/^Fecha de solicitud$/i)) || fechaDmaCP((plano.match(/Fecha y hora de envio\\s+(\\d{1,2}\\/\\d{1,2}\\/\\d{4})/i) || [])[1]) || fechaOp }];''')
rep('''      autorizacion: (String(tras(/^Numero de Autorizacion$/i) || "").match(/\\d+/) || [])[0] || null,
      importe: importeOp, moneda: monedaCP(tras(/^Moneda$/i)),
      cuenta_destino: ctaDest,''','''      autorizacion: (String(tras(/^(Numero|No\\.?) de Autorizacion$/i) || "").match(/\\d+/) || [])[0]
        || (plano.match(/(?:Numero|No\\.?) de Autorizacion\\s+(\\d+)/i) || [])[1] || null,
      importe: importeOp, moneda: monedaCP(tras(/^Moneda$/i)),
      cuenta_destino: ctaDest,''')
