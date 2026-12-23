const MESES_LARGOS_CP = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const sinAcentosCP = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const importeCP = (s) => { const n = Number(String(s || "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const fechaDmaCP = (s) => { const m = String(s || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null; };
/* "Martes 11 de Agosto de 2026, 1:09 PM": la fecha de la operación, que es la
   que trae TODO comprobante de BancaNet. La de aplicación solo viene en los
   SPEI; cuando viene, manda. */
const fechaEncabezadoCP = (texto) => {
  const m = sinAcentosCP(texto).match(/(\d{1,2}) de ([a-z]+) del? (\d{4})/i);
  const mes = m && MESES_LARGOS_CP[m[2].toLowerCase()];
  return mes ? `${m[3]}-${String(mes).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};
const monedaCP = (s) => (/USD|DLL|D[OÓ]LAR/i.test(String(s || "")) ? "USD" : "MXP");

/* Etiquetas de los comprobantes. El valor de una es lo que hay entre ella y la
   alfanumérica, "(Fecha de / Abono)") se junta solo. */
const ETIQUETAS_CP = ["Cliente", "Razón Social", "Detalle de Pago", "Pagos registrados", "Num.", "Nombre del Archivo", "Detalle de Pago", "Datos de la", "Cuentas", "Autorizadores", "Su transferencia ha sido", "Estatus", "Cuenta Origen", "Cuenta Destino", "Importe",
  "Banco", "Fecha de Aplicación", "Beneficiario", "Referencia Numérica", "Referencia Alfanumérica", "Referencia",
  "Descripción", "Concepto", "Número de autorización", "Usuario 1", "Usuario 2", "Error", "Nombre de la Empresa",
  "RFERENCIA UNICA", "REFERENCIA UNICA", "IVA", "Moneda", "COP", "Id Cop", "Importante:", "Clave de rastreo",
  "Concepto del pago", "Referencia numérica", "Referencia alfanumérica", "NO TARJETA", "Número de Operación:",
  "Fecha de Pago:", "Hora de Pago:", "Llave de Pago:", "Forma de Pago:", "Medio de Presentación:", "Cuenta Cargo:",
  "Estatus:", "Importe Pagado:", "Línea de Captura:", "Canal de Pago:", "Tipo de cuenta", "Tipo de beneficiario", "Fecha valor", "Clasificación de la operación"];
const esEtiquetaCP = (tok) => ETIQUETAS_CP.some((e) => sinAcentosCP(tok).toLowerCase() === sinAcentosCP(e).toLowerCase())
  || /^\* Este documento|^"Este documento|^Para poder descargar/.test(tok);
const valorCP = (toks, etiqueta, { hasta = 6 } = {}) => {
  const e = sinAcentosCP(etiqueta).toLowerCase();
  const i = toks.findIndex((t) => sinAcentosCP(t).toLowerCase() === e);
  if (i < 0) return null;
  const partes = [];
  for (let j = i + 1; j < toks.length && j <= i + hasta; j++) {
    if (esEtiquetaCP(toks[j])) break;
    partes.push(toks[j]);
  }
  return partes.join(" ").replace(/\s+/g, " ").trim() || null;
};

/* Una página → los pagos que trae. Tres formatos de BancaNet:
   - "Detalle de Pago" (el actual): Otras Cuentas (SPEI), mismo banco
     (sucursal/cuenta) y Pago de Servicios;
   - "Transferencia a otras cuentas" (el anterior): "Su transferencia ha sido
     Aceptada con número de autorización …";
   - la lista "Pagos registrados" de un archivo de dispersión, un renglón por
     pago (casi siempre nómina).
   `toks` son los textos de la página en el orden del PDF, sin vacíos. */
function pagosDePaginaCP(toks) {
  const texto = toks.join(" ");
  const fechaOp = fechaEncabezadoCP(texto);
  const base = { banco_origen: "Banamex", fecha_operacion: fechaOp, razon_social: valorCP(toks, "Razón Social") };

  // Lista de un archivo de dispersión: renglones Num · Tipo · Estatus · Retiro · Depósito · Importe · Moneda · Aut.
  if (toks.some((t) => /^Pagos registrados$/i.test(t)) || (toks.includes("Cuenta depósito") && toks.includes("Autorización"))) {
    const pagos = [];
    for (let i = 0; i < toks.length; i++) {
      const est = toks[i];
      if (!/^(Aceptada|Aplicada|Rechazada|Pendiente|Por verificar)$/i.test(est)) continue;
      const retiro = toks[i + 1], deposito = toks[i + 2], imp = toks[i + 3], mon = toks[i + 4];
      if (!/^\d+\/\d+$/.test(retiro || "") || !importeCP(imp)) continue;
      const aut = /^\d{4,}$/.test(toks[i + 5] || "") ? toks[i + 5] : null;
      pagos.push({ ...base, formato: "lista", estatus: est, cuenta_destino: deposito, importe: importeCP(imp),
        moneda: monedaCP(mon), autorizacion: aut, fecha: fechaOp, beneficiario: null, concepto: null });
    }
    return pagos;
  }

  // Recibo de pago de contribuciones federales (SAT): no tiene beneficiario
  // ni cuenta destino; el número de operación hace de autorización.
  if (/PAGO DE CONTRIBUCIONES/i.test(texto)) {
    return [{ ...base, formato: "sat", estatus: valorCP(toks, "Estatus:") || "Aplicada",
      autorizacion: valorCP(toks, "Número de Operación:"), importe: importeCP(valorCP(toks, "Importe Pagado:")),
      moneda: "MXP", cuenta_destino: null, beneficiario: "SAT", concepto: valorCP(toks, "Línea de Captura:"),
      fecha: fechaDmaCP(valorCP(toks, "Fecha de Pago:")) || fechaOp }].filter((x) => x.importe);
  }
  // El archivo de nómina de Banamex no trae transacciones de la app: se omite.
  if (/Archivo de N[oó]mina Banamex/i.test(texto)) return [];

  // Formato anterior.
  const mAnt = texto.match(/Su transferencia ha sido\s+(\w+)\s+con n[uú]mero de autorizaci[oó]n\s+(\d+)/i);
  if (mAnt) {
    // "Importe MXN | $ | 24,824.00" o, en el de mismo banco, "Importe | $ 1,560.50 MXN".
    const iImp = toks.findIndex((t) => /^Importe( (MXN|USD))?$/i.test(t));
    const cercanos = iImp >= 0 ? toks.slice(iImp, iImp + 4).join(" ") : "";
    const mImp = cercanos.match(/\$\s*([\d,]+\.\d{2})/);
    const impTok = mImp ? mImp[1] : null;
    const iDep = toks.findIndex((t) => /^Cuenta de dep[oó]sito o beneficiario$/i.test(t));
    const dep = iDep >= 0 ? toks.slice(iDep + 1, iDep + 6).join(" ") : "";
    const masc = dep.match(/\*+\s*(\d{3,4})/);
    const sucCta = dep.match(/\b(\d{3,4}\/\d{5,8})\b/);
    const nombre = (texto.match(/Nombre:\s*(.+?)\s*(?:\(Dato no|Datos de la)/i) || [])[1] || null;
    const bancoDest = (dep.match(/^([A-ZÁÉÍÓÚÑ0-9 .&]+?)\s*-/) || [])[1] || null;
    return [{ ...base, formato: "transferencia", estatus: mAnt[1], autorizacion: mAnt[2],
      importe: importeCP(impTok), moneda: monedaCP(cercanos),
      cuenta_destino: sucCta ? sucCta[1] : masc ? `***${masc[1]}` : null, banco_destino: bancoDest, beneficiario: nombre,
      concepto: valorCP(toks, "Concepto del pago") || valorCP(toks, "Referencia alfanumérica"), clave_rastreo: valorCP(toks, "Clave de rastreo"),
      referencia: valorCP(toks, "Referencia Numérica"),
      fecha: fechaDmaCP(valorCP(toks, "Fecha valor")) || fechaOp }];
  }

  /* v3.73.0: "Detalle de operación" (consulta del Historial de BancaNet, p. ej. un Pago de
     Servicios): no trae beneficiario ni cuenta destino; el beneficiario se toma del nombre
     del archivo al leerlo (ver leerComprobantesPDF). Las etiquetas se leen por posición:
     son genéricas ("Cuenta", "Nombre", "Fecha") y no deben afectar a los otros formatos. */
  if (toks.some((t) => /^Detalle de operaci[oó]n$/i.test(t))) {
    const tras = (re) => { const i = toks.findIndex((t) => re.test(sinAcentosCP(t))); return i >= 0 ? toks[i + 1] || null : null; };
    const importeOp = importeCP(tras(/^Importe$/i));
    if (!importeOp) return [];
    const est = String(tras(/^Estatus$/i) || "").replace(/^Aplicado$/i, "Aplicada").replace(/^Aceptado$/i, "Aceptada");
    /* v3.130.0: el mismo "Detalle de operación" de un Pago Interbancario (SPEI) sí trae la cuenta
       destino (CLABE), el nombre del beneficiario y el concepto: se leen del texto corrido, porque
       sus etiquetas vienen en columnas ("Cuenta Beneficiaria / Cargo  0128…  7245771"). */
    const plano = sinAcentosCP(texto);
    const ctaDest = (plano.match(/Cuenta Beneficiaria\s*\/\s*Cargo\s+(\d{10,18})\b/i) || [])[1] || null;
    const benefOp = ((plano.match(/Nombre del Beneficiario\s+(.+?)\s*(?:\(Dato no|Informacion de liga|\*La consulta|$)/i) || [])[1] || "")
      .replace(/[,/]+/g, " ").replace(/\s+/g, " ").trim() || null;
    const conceptoOp = ((plano.match(/Concepto del Pago\s+(.+?)\s*(?:Nombre del Beneficiario|Informacion de liga|$)/i) || [])[1] || "").trim() || null;
    const bancoOp = ((plano.match(/Institucion Beneficiaria\s*\/\s*Emisora\s+(.+?)\s*(?:Fecha y hora|Datos adicionales|$)/i) || [])[1] || "").trim() || null;
    return [{ ...base, razon_social: tras(/^Razon Social$/i) || base.razon_social, formato: "operacion", estatus: est || null,
      autorizacion: (String(tras(/^(Numero|No\.?) de Autorizacion$/i) || "").match(/\d+/) || [])[0]
        || (plano.match(/(?:Numero|No\.?) de Autorizacion\s+(\d+)/i) || [])[1] || null,
      importe: importeOp, moneda: monedaCP(tras(/^Moneda$/i)),
      cuenta_destino: ctaDest, banco_destino: bancoOp, beneficiario: benefOp,
      concepto: conceptoOp || tras(/^Nombre de la operacion$/i), referencia: (plano.match(/Referencia Numerica\s+(\d+)/i) || [])[1] || null,
      fecha: fechaDmaCP(tras(/^Fecha de solicitud$/i)) || fechaDmaCP((plano.match(/Fecha y hora de envio\s+(\d{1,2}\/\d{1,2}\/\d{4})/i) || [])[1]) || fechaOp }];
  }

  if (!toks.some((t) => /^Detalle de Pago$/i.test(t))) return [];
  const impTxt = valorCP(toks, "Importe");
  const importe = importeCP((impTxt || "").split(" ")[0]);
  if (!importe) return [];
  const destTxt = valorCP(toks, "Cuenta Destino") || "";
  const mDest = destTxt.match(/^([\d/]+)\s*(.*)$/);
  // Pago de servicios o de tarjeta de crédito: el "beneficiario" es la empresa.
  // (El número de tarjeta que traen los de tarjeta no se lee ni se guarda.)
  const servicio = /Pago de Servicios|Tarjeta de Cr[eé]dito/i.test(texto) || toks.includes("Nombre de la Empresa");
  const benef = valorCP(toks, "Beneficiario") || (mDest && mDest[2]) || (servicio ? valorCP(toks, "Nombre de la Empresa") : null);
  const iMon = valorCP(toks, "Moneda");
  return [{ ...base, formato: servicio ? "servicio" : "detalle",
    estatus: (valorCP(toks, "Estatus") || "").split(" ")[0] || null,
    autorizacion: ((valorCP(toks, "Número de autorización") || "").match(/\d+/) || [])[0] || null,
    importe, moneda: monedaCP(`${impTxt} ${iMon || ""}`),
    cuenta_destino: mDest ? mDest[1] : null, banco_destino: valorCP(toks, "Banco"),
    beneficiario: benef ? benef.replace(/[,/]+/g, " ").replace(/\s+/g, " ").trim() : null,
    concepto: valorCP(toks, "Referencia Alfanumérica") || valorCP(toks, "Concepto") || valorCP(toks, "Descripción")
      || (servicio ? valorCP(toks, "RFERENCIA UNICA") || valorCP(toks, "REFERENCIA UNICA") : null),
    referencia: valorCP(toks, "Referencia Numérica") || valorCP(toks, "Referencia"),
    fecha: fechaDmaCP(valorCP(toks, "Fecha de Aplicación", { hasta: 4 })) || fechaOp }];
}
/* ==== LECTOR DE COMPROBANTES BANAMEX (fin) ==== */
