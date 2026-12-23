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
   siguiente etiqueta: así un valor partido en dos renglones (la referencia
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
    /* v3.131.0: en "Pagos a Terceros" (mismo banco) la cuenta destino viene como Sucursal / Cuenta
       en dos columnas (destino primero): "Sucursal 9041 213 Cuenta 5636279 7245771" → 9041/5636279. */
    const sucCtaOp = plano.match(/\bSucursal\s+(\d{1,4})\s+\d{1,4}\s+Cuenta\s+(\d{4,11})\b/i);
    const ctaDest = (plano.match(/Cuenta Beneficiaria\s*\/\s*Cargo\s+(\d{10,18})\b/i) || [])[1]
      || (sucCtaOp ? `${sucCtaOp[1]}/${sucCtaOp[2]}` : null);
    const benefOp = ((plano.match(/Nombre del Beneficiario\s+(.+?)\s*(?:\(Dato no|Informacion de liga|\*La consulta|$)/i) || [])[1] || "")
      .replace(/[,/]+/g, " ").replace(/\s+/g, " ").trim() || null;
    const conceptoOp = ((plano.match(/Concepto del Pago\s+(.+?)\s*(?:Nombre del Beneficiario|Informacion de liga|$)/i) || [])[1] || "").trim()
      || tras(/^Concepto$/i) || null;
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

/* ==== RECONOCIMIENTO DE PAGOS (inicio) ==== */
const digitosCP = (s) => String(s || "").replace(/\D/g, "");
/* La cuenta del comprobante contra las del proveedor. Banamex la escribe de
   tres formas: CLABE completa (SPEI), sucursal/cuenta (mismo banco: 7008/3470567,
   que dentro de la CLABE es 700 8 + 3470567) y enmascarada (***729). */
function cuentaCoincideCP(dest, cuentas) {
  if (!dest) return false;
  const ctas = cuentas.map(digitosCP).filter((x) => x.length >= 5);
  if (!ctas.length) return false;
  const masc = String(dest).match(/^\*+(\d{3,4})$/);
  if (masc) return ctas.some((x) => x.length >= 10 && x.endsWith(masc[1]));
  const sc = String(dest).match(/^(\d{1,4})\/(\d{4,8})$/);
  if (sc) {
    const junto = sc[1].padStart(4, "0") + sc[2].padStart(7, "0");
    return ctas.some((x) => x.includes(junto) || (sc[2].length >= 6 && x.endsWith(sc[2])));
  }
  const d = digitosCP(dest);
  if (d.length < 10) return false;
  return ctas.some((x) => x === d || (x.length >= 10 && (d.endsWith(x) || x.endsWith(d))));
}
/* Palabras que no distinguen a nadie: sobran para comparar nombres. */
const VACIAS_CP = new Set(("SA DE CV RL SC SAPI SAB DEL LAS LOS CIA SOCIEDAD ANONIMA CAPITAL VARIABLE RESPONSABILIDAD "
  + "LIMITADA SPR AC MEXICO SERVICIOS SERVICIO GRUPO COMERCIALIZADORA INDUSTRIAL INDUSTRIALES SOLUCIONES "
  + "INTERNACIONAL NACIONAL CORPORATIVO EMPRESARIAL").split(" "));
const tokensCP = (s) => sinAcentosCP(s).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/)
  .filter((w) => w.length >= 3 && !VACIAS_CP.has(w));
/* Qué tanto se parece el beneficiario del banco al proveedor (0 a 1). El banco
   corta el nombre a 20 letras ("JONATHAN GONZALEZ BE"), así que una palabra
   que empieza como otra cuenta como igual. */
function nombreCoincideCP(a, b) {
  const ta = tokensCP(a), tb = tokensCP(b);
  if (!ta.length || !tb.length) return 0;
  const igual = (x, y) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)));
  /* Y pegado: el banco a veces separa o junta palabras ("TRARCTO CAMIONES" por
     TRACTOCAMIONES), así que una palabra de 5 letras o más que aparece dentro
     del nombre completo también cuenta. */
  const pegadoA = ta.join(""), pegadoB = tb.join("");
  const n1 = ta.filter((x) => tb.some((y) => igual(x, y)) || (x.length >= 5 && pegadoB.includes(x))).length;
  const n2 = tb.filter((y) => ta.some((x) => igual(x, y)) || (y.length >= 5 && pegadoA.includes(y))).length;
  return Math.min(1, Math.max(n1, n2) / Math.min(ta.length, tb.length));
}
const RAZON_CP = { OSB: "OSBOG", CTM: "CHAMPION", ISE: "INTEGRON" };
const claveCP = (p) => `${p.autorizacion || ""}|${r2(p.importe)}|${p.fecha || ""}`;

/* Decide qué hacer con cada pago leído. No escribe nada: devuelve el plan.
   Automático solo cuando no hay duda: mismo importe y moneda, y además coincide
   la cuenta destino o el nombre del beneficiario con el proveedor, y es la
   única así (o la de fecha claramente más cercana). Lo demás va a revisión. */
/* Ventana de búsqueda (v3.33.0): solo transacciones cuyo día de pago cae de un
   mes antes de hoy a hoy. Una programada a futuro no puede estar ya pagada, y
   una de hace meses ya no es candidata razonable para un comprobante nuevo. */
function ventanaComprobantesCP() {
  const hasta = hoyLocalISO();
  const d = new Date(`${hasta}T12:00:00`);
  d.setMonth(d.getMonth() - 1);
  const desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { desde, hasta };
}
const enVentanaCP = (t, v) => { const f = String(t.dia || t.fecha_pago || "").slice(0, 10); return !!f && f >= v.desde && f <= v.hasta; };

function reconocerPagosCP(pagos, { unidad, transacciones, cuentas, proveedores, yaCargados, ventana = ventanaComprobantesCP() }) {
  const provPorId = new Map(proveedores.map((p) => [p.id, p]));
  const ctasDe = (t) => {
    const xs = cuentas.filter((c) => c.id === t.cuenta_id || (t.proveedor_id && c.proveedor_id === t.proveedor_id))
      .flatMap((c) => [c.clabe, c.numero_cuenta]);
    if (t.clabe_importada) xs.push(t.clabe_importada);
    return xs.filter(Boolean);
  };
  const vigentes = transacciones.filter((t) => !estaCancelada(t) && !pendienteDeRegistro(t) && !esPadrePPD(t) && enVentanaCP(t, ventana));
  const usados = new Set();
  const evaluar = (p) => vigentes
    .filter((t) => !usados.has(t.id) && mismaMoneda(t.moneda, p.moneda) && Math.abs(r2(t.importe) - p.importe) < 0.005)
    .map((t) => {
      const cuenta = cuentaCoincideCP(p.cuenta_destino, ctasDe(t));
      const nombre = Math.max(nombreCoincideCP(p.beneficiario, t.proveedor),
        nombreCoincideCP(p.beneficiario, provPorId.get(t.proveedor_id)?.nombre));
      const ref = t.fecha_pago || String(t.enviado_pagos_at || "").slice(0, 10) || t.dia;
      const dias = p.fecha && ref ? Math.abs((Date.parse(p.fecha) - Date.parse(ref)) / 864e5) : 999;
      return { t, cuenta, nombre, fuerte: cuenta || nombre >= 0.6, dias };
    })
    .sort((a, b) => (b.fuerte - a.fuerte) || (a.dias - b.dias));
  const unoClaro = (xs) => xs.length === 1 || (xs.length > 1 && xs[1].dias - xs[0].dias >= 7) ? xs[0] : null;
  const razon = RAZON_CP[unidad];

  // Primero los que traen cuenta destino: son los que se reconocen con más certeza.
  const orden = pagos.map((p, i) => ({ p, i })).sort((a, b) => ((a.p.formato === "lista") - (b.p.formato === "lista"))
    || (!!b.p.cuenta_destino - !!a.p.cuenta_destino) || (a.i - b.i));
  const res = new Array(pagos.length);
  const vistos = new Set();
  for (const { p, i } of orden) {
    const r = { pago: p, candidatos: [] };
    res[i] = r;
    if (p.autorizacion) {
      if (vistos.has(claveCP(p))) { r.estado = "omitido"; r.motivo = "Es el mismo pago que otro comprobante de esta carga."; continue; }
      vistos.add(claveCP(p));
    }
    if (razon && p.razon_social && !sinAcentosCP(p.razon_social).toUpperCase().includes(razon)) {
      r.estado = "omitido"; r.motivo = `Es de ${p.razon_social}, no de ${unidad}. Cámbiate a esa compañía para cargarlo.`; continue;
    }
    if (!/^(Aceptada|Aplicada)$/i.test(p.estatus || "")) {
      r.estado = "omitido"; r.motivo = `El banco lo marca como "${p.estatus || "sin estatus"}": no es un pago hecho.`; continue;
    }
    if (yaCargados.has(claveCP(p))) {
      r.estado = "ya_cargado"; r.t = vigentes.find((t) => t.id === yaCargados.get(claveCP(p))) || null;
      r.motivo = "Este comprobante ya se había cargado antes."; continue;
    }
    const cands = evaluar(p);
    r.candidatos = cands;
    const pend = cands.filter((c) => c.t.status !== "Pagado");
    const pag = cands.filter((c) => c.t.status === "Pagado");
    const fuertes = pend.filter((c) => c.fuerte);
    const elegido = unoClaro(fuertes);
    if (elegido) {
      r.estado = "pagar"; r.t = elegido.t; r.por = elegido.cuenta ? "importe y cuenta" : "importe y nombre";
      usados.add(elegido.t.id); continue;
    }
    if (fuertes.length) {
      r.estado = "revisar"; r.motivo = `Hay ${fuertes.length} transacciones pendientes de este proveedor por el mismo importe. Elige cuál pagó este comprobante.`; continue;
    }
    if (pend.length) {
      r.estado = "revisar";
      r.motivo = pend.length === 1
        ? "Coincide el importe, pero ni la cuenta ni el nombre del beneficiario coinciden con el proveedor. Confírmala si es la correcta."
        : `Hay ${pend.length} transacciones pendientes por el mismo importe, de proveedores que no coinciden con el beneficiario. Elige la correcta.`;
      continue;
    }
    /* v3.94.0: una transferencia que paga VARIAS transacciones del mismo proveedor
       (p. ej. 6,125 + 2,195 = 8,320). Se busca la combinación de 2 a 5 pendientes del
       beneficiario (por cuenta o nombre) que sume exacto el importe. Solo si hay UNA. */
    if (!pend.length) {
      const delBenef = vigentes.filter((t) => !usados.has(t.id) && t.status !== "Pagado" && mismaMoneda(t.moneda, p.moneda)
        && r2(t.importe) > 0 && Math.round(r2(t.importe) * 100) <= Math.round(p.importe * 100) + 8
        && (cuentaCoincideCP(p.cuenta_destino, ctasDe(t))
          || Math.max(nombreCoincideCP(p.beneficiario, t.proveedor), nombreCoincideCP(p.beneficiario, provPorId.get(t.proveedor_id)?.nombre)) >= 0.6))
        .sort((a, b) => r2(b.importe) - r2(a.importe));
      /* v3.129.0: primero los grupos naturales — todas las pendientes del beneficiario de una
         misma compra SAE, o de un mismo día de pago — sin límite de cuántas son (p. ej. las 8
         facturas de PQ008500 en una sola transferencia). Si exactamente un grupo cuadra
         (con el redondeo de 1 centavo por transacción), se toma. */
      {
        const meta = Math.round(p.importe * 100);
        const grupos = new Map();
        for (const t of delBenef) {
          for (const k of [t.folio_compra_sae && `f:${String(t.folio_compra_sae).trim().toUpperCase()}`, t.dia && `d:${t.dia}`].filter(Boolean)) {
            if (!grupos.has(k)) grupos.set(k, []);
            grupos.get(k).push(t);
          }
        }
        const cuadran = new Map();
        for (const xs of grupos.values()) {
          // v3.131.0: también de una sola transacción (cuenta o nombre + importe con 1 centavo de redondeo).
          const suma = xs.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0);
          if (Math.abs(suma - meta) <= xs.length) cuadran.set(xs.map((t) => t.id).sort().join(","), xs);
        }
        if (cuadran.size === 1) {
          const ts = [...cuadran.values()][0].sort((a, b) => String(a.folio_transaccion).localeCompare(String(b.folio_transaccion)));
          const difC = ts.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0) - meta;
          r.estado = "pagar"; r.t = ts[0]; r.ts = ts;
          r.por = (ts.length === 1 ? "importe y beneficiario" : `suma de ${ts.length} transacciones del mismo beneficiario`)
            + (difC ? ` (diferencia de redondeo de ${(Math.abs(difC) / 100).toFixed(2)})` : "");
          ts.forEach((t) => usados.add(t.id)); continue;
        }
      }
      if (delBenef.length >= 2 && delBenef.length <= 18) {
        const combos = [];
        const maxN = delBenef.length <= 12 ? 8 : 5;
        const meta = Math.round(p.importe * 100);
        const buscar = (desde, suma, elegidas) => {
          if (combos.length > 2) return;
          /* v3.127.0: se aceptan diferencias de redondeo de hasta 1 centavo por transacción
             (3 transacciones: hasta 3 centavos), porque el banco redondea el total. */
          if (elegidas.length >= 2 && Math.abs(suma - meta) <= elegidas.length) { combos.push([...elegidas]); return; }
          if (elegidas.length >= maxN || suma > meta + maxN) return;
          for (let j = desde; j < delBenef.length; j++) {
            elegidas.push(delBenef[j]);
            buscar(j + 1, suma + Math.round(r2(delBenef[j].importe) * 100), elegidas);
            elegidas.pop();
          }
        };
        buscar(0, 0, []);
        if (combos.length === 1) {
          const ts = combos[0].sort((a, b) => String(a.folio_transaccion).localeCompare(String(b.folio_transaccion)));
          r.estado = "pagar"; r.t = ts[0]; r.ts = ts;
          const difC = Math.round(ts.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0) - Math.round(p.importe * 100));
          r.por = `suma de ${ts.length} transacciones del mismo beneficiario` + (difC ? ` (diferencia de redondeo de ${(Math.abs(difC) / 100).toFixed(2)})` : "");
          ts.forEach((t) => usados.add(t.id)); continue;
        }
        if (combos.length > 1) {
          r.estado = "revisar";
          r.motivo = `El importe coincide con la suma de varias combinaciones de transacciones de este beneficiario (p. ej. ${combos[0].map((t) => t.folio_transaccion).join(" + ")}). Revísalo a mano.`;
          continue;
        }
      }
    }
    /* v3.128.0: si no cuadra exacto (ni con redondeo de centavos), se busca la suma de 1 a 5
       pendientes del mismo beneficiario más cercana al importe, con una diferencia de hasta
       $10 (o 0.5% si es menos). No se aplica sola: se PROPONE con la diferencia a la vista. */
    if (!pag.length || !pag.some((c) => c.fuerte)) {
      const tolC = Math.round(Math.min(10, p.importe * 0.005) * 100);
      const meta = Math.round(p.importe * 100);
      const delBenef = vigentes.filter((t) => !usados.has(t.id) && t.status !== "Pagado" && mismaMoneda(t.moneda, p.moneda)
        && r2(t.importe) > 0 && Math.round(r2(t.importe) * 100) <= meta + tolC
        && (cuentaCoincideCP(p.cuenta_destino, ctasDe(t))
          || Math.max(nombreCoincideCP(p.beneficiario, t.proveedor), nombreCoincideCP(p.beneficiario, provPorId.get(t.proveedor_id)?.nombre)) >= 0.6))
        .sort((a, b) => r2(b.importe) - r2(a.importe));
      if (tolC > 0 && delBenef.length && delBenef.length <= 18) {
        let mejores = []; let mejorDif = Infinity;
        const buscar = (desde, suma, elegidas) => {
          if (elegidas.length) {
            const dif = Math.abs(suma - meta);
            if (dif <= tolC) {
              if (dif < mejorDif) { mejorDif = dif; mejores = [[...elegidas]]; }
              else if (dif === mejorDif && mejores.length < 3) mejores.push([...elegidas]);
            }
          }
          if (elegidas.length >= 5 || suma > meta + tolC) return;
          for (let j = desde; j < delBenef.length; j++) {
            elegidas.push(delBenef[j]);
            buscar(j + 1, suma + Math.round(r2(delBenef[j].importe) * 100), elegidas);
            elegidas.pop();
          }
        };
        buscar(0, 0, []);
        if (mejores.length) {
          const ts = mejores[0].sort((a, b) => String(a.folio_transaccion).localeCompare(String(b.folio_transaccion)));
          const suma = ts.reduce((s, t) => s + Math.round(r2(t.importe) * 100), 0) / 100;
          const dif = Math.round((p.importe - suma) * 100) / 100;
          r.estado = "revisar"; r.propuesta = ts;
          r.motivo = `Propuesta: ${ts.length === 1 ? "esta transacción suma" : `estas ${ts.length} transacciones suman`} ${money(suma, p.moneda)} y el comprobante es por ${money(p.importe, p.moneda)}: `
            + `diferencia de ${money(Math.abs(dif), p.moneda)} (${dif > 0 ? "se pagó de más" : "se pagó de menos"}). Acéptala solo si es el pago correcto.`
            + (mejores.length > 1 ? " Hay otra combinación con la misma diferencia: revísalo." : "");
          continue;
        }
      }
    }
    const yaPag = unoClaro(pag.filter((c) => c.fuerte && c.dias <= 5));
    if (yaPag) {
      r.estado = "adjuntar"; r.t = yaPag.t; r.motivo = "Ya estaba Pagada: solo se le adjunta el comprobante.";
      usados.add(yaPag.t.id); continue;
    }
    r.estado = pag.length ? "revisar" : "sin_transaccion";
    r.motivo = pag.length
      ? "Solo hay transacciones ya pagadas por este importe, y no es claro que sean de este pago. Si es una de ellas, elígela para adjuntarle el comprobante."
      : `No hay ninguna transacción de esta compañía por este importe y moneda con día de pago del ${fmtFecha(ventana.desde)} al ${fmtFecha(ventana.hasta)}. Si es un gasto de la app, revisa su día de pago o regístralo y vuelve a cargar el comprobante.`;
  }
  return res;
}
/* ==== RECONOCIMIENTO DE PAGOS (fin) ==== */
