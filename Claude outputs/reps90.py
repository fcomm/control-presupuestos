rep('''// Inserta una transacción nueva reintentando el folio si otra persona (u otra''','''/* v3.89.0: registrar varias de un jalón. Antes cada una consultaba el folio más alto,
   se registraba y generaba su REG antes de pasar a la siguiente (~8 viajes a la base cada
   una). Ahora: (1) los folios se asignan seguidos, consultando el más alto UNA vez por
   prefijo y reintentando solo si alguien más tomó el número; (2) los REG se generan
   después, varios a la vez. Las parcialidades van al final, cuando su compra ya tiene folio.
   Devuelve las transacciones registradas, en el mismo orden en que entraron. */
async function registrarVariasTransacciones(transaccionesApi, lista, unidad, transUnidad, alAvanzar) {
  const pend = lista.filter(pendienteDeRegistro);
  const normales = pend.filter((t) => !esParcialidad(t)), parciales = pend.filter(esParcialidad);
  const siguiente = new Map();   // prefijo -> siguiente número a probar
  const hechas = new Map();
  let k = 0;
  for (const t of normales) {
    alAvanzar?.({ fase: "folios", hechas: k, total: pend.length });
    const ahora = t.registrada_en || new Date().toISOString();
    if (t.folio_transaccion) { hechas.set(t.id, await transaccionesApi.update(t.id, { registrada_en: ahora })); k++; continue; }
    const mes = t.mes || (t.dia ? MESES[Number(String(t.dia).slice(5, 7)) - 1] : null);
    const anio = t.anio || (t.dia ? Number(String(t.dia).slice(0, 4)) : new Date().getFullYear());
    const { prefix, siguiente: local } = nextFolioTransaccion(unidad, mes, anio, transUnidad, 0);
    if (!siguiente.has(prefix)) siguiente.set(prefix, Math.max(local, (await maxFolioTransaccionReal(prefix)) + 1));
    for (let intento = 0; ; intento++) {
      const n = siguiente.get(prefix);
      try {
        hechas.set(t.id, await transaccionesApi.update(t.id, { folio_transaccion: `${prefix}${String(n).padStart(3, "0")}`, registrada_en: ahora }));
        siguiente.set(prefix, n + 1);
        break;
      } catch (err) {
        const choco = /folio_transaccion|idx_transacciones_folio_transaccion/i.test(err?.message || "");
        if (!choco || intento >= 8) throw err;
        // Otro usuario tomó ese número: se vuelve a leer el más alto real.
        siguiente.set(prefix, Math.max(n + 1, (await maxFolioTransaccionReal(prefix)) + 1));
      }
    }
    k++;
  }
  // Parcialidades: con la lista ya actualizada, para encontrar el folio de su compra.
  const actualizadas = transUnidad.map((x) => hechas.get(x.id) || x);
  for (const t of parciales) {
    alAvanzar?.({ fase: "folios", hechas: k, total: pend.length });
    hechas.set(t.id, await registrarTransaccion(transaccionesApi, t, unidad, actualizadas));
    k++;
  }
  alAvanzar?.({ fase: "folios", hechas: k, total: pend.length });
  return lista.map((t) => hechas.get(t.id) || t);
}

/* Genera varios REG a la vez (3 en paralelo). Los que fallan se avisan, no detienen. */
async function generarPolizasVarias(transaccionesApi, lista, unidad, partidas, alAvanzar, enParalelo = 3) {
  const fallidas = [];
  let i = 0, hechas = 0;
  const trabajador = async () => {
    while (i < lista.length) {
      const t = lista[i++];
      try { await generarPolizaTransaccion(transaccionesApi, t, unidad, partidas); }
      catch (err) { fallidas.push(t.folio_transaccion || t.id); console.warn(`REG de ${t.folio_transaccion || t.id}:`, err); }
      hechas++;
      alAvanzar?.({ fase: "reg", hechas, total: lista.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(enParalelo, lista.length) }, trabajador));
  return fallidas;
}

// Inserta una transacción nueva reintentando el folio si otra persona (u otra''')
rep('''    setRegistrando(true);
    try {
      /* Una por una y no en lote: cada folio se confirma contra la base y se
         reintenta si choca. Un insert masivo calcularía todos los números de
         golpe y el primer choque tumbaría el resto. */
      for (const t of pend) {
        const reg = await registrarTransaccion(transaccionesApi, t, unidad, transUnidad);
        await polizaDe(reg || t);
      }
      setSeleccionadas(new Set());''','''    setRegistrando(true);
    try {
      /* v3.89.0: primero todos los folios (rápido), luego los REG varios a la vez. */
      const avance = (a) => setRegistrando(a.fase === "folios" ? `Folios ${a.hechas}/${a.total}…` : `REG ${a.hechas}/${a.total}…`);
      const regs = await registrarVariasTransacciones(transaccionesApi, pend, unidad, transUnidad, avance);
      setSeleccionadas(new Set());
      const fallidas = await generarPolizasVarias(transaccionesApi, regs, unidad, partidas, avance);
      if (fallidas.length) alert(`Registradas: ${regs.length}. No se pudo generar el REG de: ${fallidas.join(", ")}. Rehazlos con Generar REG.`);''')
rep('''  const registrarSiHaceFalta = async (ids) => {
    for (const id of ids) {
      const t = transUnidad.find((x) => x.id === id);
      if (pendienteDeRegistro(t)) {
        const reg = await registrarTransaccion(transaccionesApi, t, unidad, transUnidad);
        await polizaDe(reg || t);
      }
    }
  };''','''  const registrarSiHaceFalta = async (ids) => {
    const pend = ids.map((id) => transUnidad.find((x) => x.id === id)).filter(pendienteDeRegistro);
    if (!pend.length) return;
    const regs = await registrarVariasTransacciones(transaccionesApi, pend, unidad, transUnidad);
    await generarPolizasVarias(transaccionesApi, regs, unidad, partidas);
  };''')
rep('''                  {registrando ? "Registrando…" : `Registrar ${sinRegistrar}`}''','''                  {registrando ? (typeof registrando === "string" ? registrando : "Registrando…") : `Registrar ${sinRegistrar}`}''')
rep('''      const conPoliza = [];
      for (const t of aRegistrar) conPoliza.push((await registrarTransaccion(transaccionesApi, t, unidad, todasUnidad)) || t);''','''      const conPoliza = await registrarVariasTransacciones(transaccionesApi, aRegistrar, unidad, todasUnidad);''')
