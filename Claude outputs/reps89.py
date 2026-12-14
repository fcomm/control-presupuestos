rep('''const palabrasClave = (s) => new Set(normTxt(s).split(" ").filter((w) => w.length >= 4));''','''/* v3.88.0: raíces del concepto para comparar conceptos entre sí y contra la partida.
   Abreviaturas comunes (MANTTO = MANTENIMIENTO), plurales fuera, raíz de 6 letras, códigos de
   unidad juntos (ISE-V62 = ISEV62) y sin palabras de relleno. */
const SINONIMOS_CONCEPTO = { MANTTO: "MANTENIMIENTO", MTTO: "MANTENIMIENTO", MANTO: "MANTENIMIENTO", MANT: "MANTENIMIENTO",
  COMB: "COMBUSTIBLE", GASOLINA: "COMBUSTIBLE", DIESEL: "COMBUSTIBLE", GAS: "COMBUSTIBLE", REFACC: "REFACCION", REF: "REFACCION",
  RENTA: "ARRENDAMIENTO", ARREND: "ARRENDAMIENTO", HONOR: "HONORARIOS" };
const RELLENO_CONCEPTO = new Set(["SERVICIO", "SERVICIOS", "PAGO", "PAGOS", "PARA", "DEL", "LOS", "LAS", "CON", "POR", "AREA", "ZONA",
  "SALDO", "ESTIMADO", "MES", "UNIDAD", "UNIDADES", "SUMINISTRO", "TAMPS", "VER", "SEMANA", "CORRESPONDIENTE", "FACTURA"]);
function raicesConcepto(s) {
  const t = normTxt(s).replace(/\\b([A-Z]{2,4}) ([A-Z]?\\d{1,4})\\b/g, "$1$2");
  const out = new Set();
  for (let w of t.split(" ")) {
    if (!w || RELLENO_CONCEPTO.has(w)) continue;
    if (/\\d/.test(w)) { if (w.length >= 3) out.add(w); continue; }
    w = SINONIMOS_CONCEPTO[w] || w;
    if (w.length < 4 || RELLENO_CONCEPTO.has(w)) continue;
    out.add(w.replace(/(ES|S)$/, "").slice(0, 6));
  }
  return out;
}
const parecidoConceptos = (a, b) => {
  if (!a.size || !b.size) return 0;
  let c = 0; for (const w of a) if (b.has(w)) c++;
  return c / Math.min(a.size, b.size) * 0.6 + c / Math.max(a.size, b.size) * 0.4;
};
const palabrasClave = (s) => raicesConcepto(s);''')
rep('''  const pistas = useMemo(() => {
    const sol = (t) => normTxt(t.solicitante), area = (t) => normTxt(t.area), prov = (t) => t.proveedor_id || "";''','''  /* Historial con las raíces de su concepto y la "clave" de su partida, para buscar transacciones
     con un concepto parecido (lo que más dice de la partida, la zona y el proyecto). */
  const histConcepto = useMemo(() => hist.map((t) => {
    const p = t.partida_id && partidaPorId.get(t.partida_id);
    return { t, raices: raicesConcepto(t.concepto_detallado), clave: p ? normTxt(p.concepto || p.categoria) : "" };
  }).filter((x) => x.raices.size), [hist, partidaPorId]);

  const pistas = useMemo(() => {
    const sol = (t) => normTxt(t.solicitante), area = (t) => normTxt(t.area), prov = (t) => t.proveedor_id || "";''')
# Usar conceptos parecidos en zona/proyecto y reescribir la partida
rep('''      const fuentes = (campo) => [
        { dist: pistas[campo].sol.get(pistas.sol(t)), peso: 3, nombre: "solicitante" },
        { dist: provId ? pistas[campo].prov.get(provId) : null, peso: 3, nombre: "proveedor" },
        { dist: pistas[campo].area.get(pistas.area(t)), peso: 2, nombre: "área" },
      ];''','''      /* Transacciones registradas con concepto parecido (más peso si son del mismo proveedor). */
      const raices = raicesConcepto(t.concepto_detallado);
      const parecidas = [];
      if (raices.size) for (const h of histConcepto) {
        const s = parecidoConceptos(raices, h.raices);
        if (s >= 0.5) parecidas.push({ h, peso: s * (provId && h.t.proveedor_id === provId ? 2 : 1) });
      }
      const distParecidas = (campo) => {
        const m = new Map();
        for (const { h, peso } of parecidas) { const v = String(h.t[campo] || "").trim(); if (v) m.set(v, (m.get(v) || 0) + peso); }
        return m.size ? m : null;
      };
      const fuentes = (campo) => [
        { dist: distParecidas(campo), peso: 3, nombre: "concepto parecido" },
        { dist: pistas[campo].sol.get(pistas.sol(t)), peso: 3, nombre: "solicitante" },
        { dist: provId ? pistas[campo].prov.get(provId) : null, peso: 2, nombre: "proveedor" },
        { dist: pistas[campo].area.get(pistas.area(t)), peso: 2, nombre: "área" },
      ];''')
rep('''        const habit = provId ? pistas.partidaHabitual.get(provId) : null;
        const totHabit = habit ? [...habit.values()].reduce((s, x) => s + x, 0) : 0;
        const pc = palabrasClave(t.concepto_detallado);
        r.partida = candidatas.map((p) => {
          let s = 0; const por = [];
          if (proyecto && normTxt(p.proyecto) === normTxt(proyecto)) { s += 2; por.push("proyecto"); }
          if (zona && normTxt(p.zona) === normTxt(zona)) { s += 2; por.push("zona"); }
          if (t.categoria && normTxt(p.categoria) === normTxt(t.categoria)) { s += 2; por.push("categoría"); }
          const h = habit?.get(normTxt(p.concepto || p.categoria)) || 0;
          if (h) { s += 3 * h / totHabit + 1; por.push(`el proveedor la usa ${h}/${totHabit}`); }
          const comunes = [...palabrasClave(`${p.concepto} ${p.categoria}`)].filter((w) => pc.has(w)).length;
          if (comunes) { s += Math.min(comunes, 3) * 0.7; por.push("concepto"); }
          return { valor: p.id, etiqueta: `${p.folio || ""} ${p.concepto || p.categoria || ""}`.trim(), score: Math.min(s / 8, 1), por: por.join(", ") };
        }).filter((x) => x.score > 0.15).sort((a, b) => b.score - a.score).slice(0, 5);''','''        /* v3.88.0: manda el CONCEPTO. Lo más fuerte es en qué partida quedaron las transacciones
           con concepto parecido (sobre todo del mismo proveedor); luego el parecido del concepto con
           la partida y la categoría. Lo que el proveedor usa en general solo desempata. */
        const porClave = new Map(); let totClave = 0;
        for (const { h, peso } of parecidas) if (h.clave) { porClave.set(h.clave, (porClave.get(h.clave) || 0) + peso); totClave += peso; }
        const habit = provId ? pistas.partidaHabitual.get(provId) : null;
        const totHabit = habit ? [...habit.values()].reduce((s, x) => s + x, 0) : 0;
        const catTx = raicesConcepto(t.categoria);
        r.partida = candidatas.map((p) => {
          let s = 0; const por = [];
          const clave = normTxt(p.concepto || p.categoria);
          const rp = raicesConcepto(`${p.concepto || ""} ${p.categoria || ""} ${p.rubro || ""}`);
          const c = porClave.get(clave) || 0;
          if (c) { s += 4 * c / totClave; por.push(`conceptos parecidos ${Math.round(100 * c / totClave)}%`); }
          const sc = parecidoConceptos(raices, rp);
          if (sc > 0) { s += 3 * sc; por.push("concepto"); }
          if (catTx.size && parecidoConceptos(catTx, rp) >= 0.5) { s += 1.5; por.push("categoría"); }
          if (proyecto && normTxt(p.proyecto) === normTxt(proyecto)) { s += 0.7; por.push("proyecto"); }
          if (zona && normTxt(p.zona) === normTxt(zona)) { s += 0.7; por.push("zona"); }
          const h = habit?.get(clave) || 0;
          if (h && !totClave) { s += 0.8 * h / totHabit; por.push(`el proveedor la usa ${h}/${totHabit}`); }
          return { valor: p.id, etiqueta: `${p.folio || ""} ${p.concepto || p.categoria || ""}`.trim(), score: Math.min(s / 6, 1), por: por.join(", ") };
        }).filter((x) => x.score > 0.12).sort((a, b) => b.score - a.score).slice(0, 5);''')
rep('''  }, [borradores, provsUnidad, pistas, partidas, unidad]);''','''  }, [borradores, provsUnidad, pistas, partidas, unidad, histConcepto]);''')
