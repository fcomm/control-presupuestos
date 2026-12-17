/* v3.97.0 — Seguros de la flotilla.
   Compara las pólizas de un año (vehiculo_polizas) con la decisión de renovación de cada
   unidad para el año siguiente (vehiculos.seguro_renovar_anio / seguro_no_renovar_anio),
   permite revisar y decidir unidad por unidad o en bloque, ligar a mano las pólizas que no
   se reconocieron, importar pólizas desde el Excel de la aseguradora y sacar el listado final. */
import { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { T } from "../base/tema";
import { Button, TextInput, Select, Pill, KpiCard, Panel, Modal, EmptyState, tableStyle, thStyle, tdStyle } from "../base/ui";
import { money } from "../base/formato";

/* v3.101.0: columnas de la tabla de unidades, con ancho ajustable (se recuerda). */
const COLS_SEG = [
  ["eco", "Económico", 110], ["unidad", "Unidad", 170], ["placas", "Placas / serie", 160], ["ubic", "Ubicación", 110],
  ["estatus", "Estatus en la app", 190], ["poliza", "Póliza", 120], ["prima", "Prima", 105], ["estado", "Estado", 120], ["decision", "Decisión", 150],
];

const ESTADOS = {
  renueva:    { label: "Renueva",      tono: "teal" },
  alta:       { label: "Alta nueva",   tono: "accent" },
  no_renovar: { label: "No renovar",   tono: "red" },
  pendiente:  { label: "Por decidir",  tono: "amber" },
};
const normSerie = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IQ]/g, (c) => (c === "I" ? "1" : "0"));
const normMotor = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const MOTOR_NULO = new Set(["", "SN", "SNUMERO", "NOAPLICA", "HECHOENUSA", "NA"]);
const sugiereBaja = (v) => ["No Encontrado", "Vendida", "Baja"].includes(v?.estatus_administrativo) || v?.estatus_funcional === "Fuera de Servicio";
const unidadTxt = (v) => [v.fabricante, v.modelo || v.tipo, v.anio].filter(Boolean).join(" ");

/* Liga una póliza a una unidad: serie exacta, motor, últimos 8 de la serie, o una serie que empieza con la otra. */
function ligarPoliza(p, vehiculos) {
  const s = normSerie(p.serie), m = normMotor(p.motor);
  const deCia = vehiculos.filter((v) => !p.compania || v.compania === p.compania || !v.compania);
  const uno = (xs, por) => (xs.length === 1 ? { v: xs[0], por } : null);
  if (s) {
    const r = uno(vehiculos.filter((v) => normSerie(v.vin) === s), "serie");
    if (r) return r;
  }
  if (m && !MOTOR_NULO.has(m)) {
    const r = uno(vehiculos.filter((v) => normMotor(v.no_motor) === m), "motor");
    if (r) return r;
  }
  if (s.length >= 8) {
    const r = uno(deCia.filter((v) => normSerie(v.vin).length >= 8 && normSerie(v.vin).endsWith(s.slice(-8))), "serie (últimos 8)");
    if (r) return r;
  }
  if (s.length >= 10) {
    const r = uno(deCia.filter((v) => { const x = normSerie(v.vin); return x.length >= 10 && (x.startsWith(s) || s.startsWith(x)); }), "serie incompleta");
    if (r) return r;
  }
  return null;
}

async function leerExcelPolizas(archivo) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await archivo.arrayBuffer());
  const ws = wb.worksheets[0];
  const texto = (c) => {
    const v = c?.value;
    if (v == null) return "";
    if (typeof v === "object") return String(v.result ?? v.text ?? (v.richText ? v.richText.map((x) => x.text).join("") : "")).trim();
    return String(v).trim();
  };
  let filaH = 0, col = {};
  ws.eachRow((row, n) => {
    if (filaH) return;
    const vals = row.values.map((x, i) => [i, texto(row.getCell(i))]);
    if (vals.some(([, t]) => /p[oó]liza/i.test(t))) {
      filaH = n;
      vals.forEach(([i, t]) => {
        const k = t.toLowerCase();
        if (/p[oó]liza/.test(k)) col.poliza = i;
        else if (/vigencia/.test(k)) col.vigencia = i;
        else if (/serie/.test(k)) col.serie = i;
        else if (/motor/.test(k)) col.motor = i;
        else if (/carga/.test(k)) col.carga = i;
        else if (/^auto$|veh[ií]culo|descripci/.test(k)) col.descripcion = i;
        else if (/a[ñn]o/.test(k)) col.anio_unidad = i;
        else if (/versi[oó]n/.test(k)) col.version = i;
        else if (/total|prima|importe/.test(k)) col.prima = i;
      });
    }
  });
  if (!filaH || !col.poliza) throw new Error("No encontré la fila de encabezados (con la columna Número de póliza).");
  const out = [];
  ws.eachRow((row, n) => {
    if (n <= filaH) return;
    const g = (k) => (col[k] ? texto(row.getCell(col[k])) : "");
    const poliza = g("poliza");
    if (!poliza || !/\d/.test(poliza) || /total/i.test(poliza)) return;
    const prima = Number(String(g("prima")).replace(/[$,\s]/g, ""));
    out.push({
      poliza, vigencia: g("vigencia") || null, serie: g("serie") || null, motor: g("motor") || null,
      carga: g("carga") || null, descripcion: g("descripcion") || null, version: g("version") || null,
      anio_unidad: Number(g("anio_unidad")) || null, prima: Number.isFinite(prima) ? prima : null,
    });
  });
  return out;
}

function ImportarPolizasModal({ companias, vehiculos, anioDefecto, onClose, onListo }) {
  const [cia, setCia] = useState(companias[0] || "");
  const [anio, setAnio] = useState(String(anioDefecto));
  const [aseg, setAseg] = useState("HDI");
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState(false);

  const leer = async (f) => {
    setError(""); setFilas(null);
    try { setFilas(await leerExcelPolizas(f)); } catch (e) { setError(e.message || String(e)); }
  };
  const conLiga = useMemo(() => (filas || []).map((p) => ({ ...p, liga: ligarPoliza({ ...p, compania: cia }, vehiculos) })), [filas, cia, vehiculos]);
  const guardar = async () => {
    setTrabajando(true); setError("");
    try {
      const { data: ya } = await supabase.from("vehiculo_polizas").select("poliza, vehiculo_id, ligada_por")
        .eq("compania", cia).eq("anio", Number(anio));
      const previas = new Map((ya || []).map((x) => [x.poliza, x]));
      const regs = conLiga.map((p) => {
        const prev = previas.get(p.poliza);
        // Una liga hecha a mano se respeta.
        const manual = prev?.vehiculo_id && /manual/.test(prev?.ligada_por || "");
        return {
          compania: cia, anio: Number(anio), aseguradora: aseg || null, poliza: p.poliza, vigencia: p.vigencia, serie: p.serie,
          motor: p.motor, carga: p.carga, descripcion: p.descripcion, version: p.version, anio_unidad: p.anio_unidad, prima: p.prima,
          vehiculo_id: manual ? prev.vehiculo_id : (p.liga?.v.id || prev?.vehiculo_id || null),
          ligada_por: manual ? prev.ligada_por : (p.liga?.por || prev?.ligada_por || null),
          es_equipo: /GR[UÚ]A/i.test(p.descripcion || ""),
          updated_at: new Date().toISOString(),
        };
      });
      const { error: e } = await supabase.from("vehiculo_polizas").upsert(regs, { onConflict: "compania,anio,poliza" });
      if (e) throw e;
      onListo(`${regs.length} póliza(s) de ${cia} ${anio} guardadas; ${regs.filter((r) => r.vehiculo_id).length} ligadas a una unidad.`);
    } catch (e) { setError(e.message || String(e)); }
    setTrabajando(false);
  };
  const ligadas = conLiga.filter((p) => p.liga).length;
  return (
    <Modal title="Importar pólizas desde Excel" onClose={onClose} width={760}
      subtitle="El Excel de la aseguradora con columnas Número de póliza, Vigencia, Serie, Número de motor, Carga, Auto, Año, Versión y Total. Cada póliza se liga a su unidad por serie o motor.">
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
        <label style={{ fontSize: 12 }}>Compañía<br />
          <Select value={cia} onChange={(e) => setCia(e.target.value)}>{companias.map((c) => <option key={c}>{c}</option>)}</Select>
        </label>
        <label style={{ fontSize: 12 }}>Año de vigencia<br /><TextInput value={anio} onChange={(e) => setAnio(e.target.value.replace(/\D/g, "").slice(0, 4))} style={{ width: 90 }} /></label>
        <label style={{ fontSize: 12 }}>Aseguradora<br /><TextInput value={aseg} onChange={(e) => setAseg(e.target.value)} style={{ width: 120 }} /></label>
        <label style={{ fontSize: 12 }}>Archivo<br /><input type="file" accept=".xlsx" onChange={(e) => e.target.files[0] && leer(e.target.files[0])} /></label>
      </div>
      {error && <div style={{ color: T.red, fontSize: 12.5, marginBottom: 8 }}>{error}</div>}
      {filas && (
        <>
          <div style={{ fontSize: 12.5, marginBottom: 8 }}>
            {filas.length} póliza(s) leídas, prima {money(filas.reduce((s, p) => s + (p.prima || 0), 0))}. <b>{ligadas}</b> ligadas a una unidad; {filas.length - ligadas} sin unidad (se ligan después a mano).
          </div>
          <div style={{ maxHeight: 320, overflow: "auto", border: `1px solid ${T.borderSoft}`, borderRadius: 6 }}>
            <table style={{ ...tableStyle, fontSize: 11.5 }}>
              <thead><tr>{["Póliza", "Auto", "Serie", "Prima", "Unidad"].map((h) => <th key={h} style={{ ...thStyle, position: "sticky", top: 0, background: T.panel }}>{h}</th>)}</tr></thead>
              <tbody>{conLiga.map((p) => (
                <tr key={p.poliza}>
                  <td style={tdStyle}>{p.poliza}</td><td style={tdStyle}>{p.descripcion} {p.anio_unidad}</td>
                  <td style={{ ...tdStyle, fontFamily: T.fontMono }}>{p.serie}</td>
                  <td style={{ ...tdStyle, textAlign: "right" }}>{p.prima != null ? money(p.prima) : "—"}</td>
                  <td style={tdStyle}>{p.liga ? <span>{p.liga.v.no_economico} <span style={{ color: T.textFaint }}>({p.liga.por})</span></span> : <span style={{ color: T.amber }}>sin unidad</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button disabled={!filas?.length || trabajando || !/^\d{4}$/.test(anio)} onClick={guardar}>{trabajando ? "Guardando…" : `Guardar ${filas?.length || ""} póliza(s)`}</Button>
      </div>
    </Modal>
  );
}

/* v3.99.0: Agrupar por, con las mismas piezas que el resto de la app (llegan por props). */
const SEG_GRUPOS = [
  { value: "compania", label: "Compañía" },
  { value: "_estado", label: "Estado" },
  { value: "_ubic", label: "Ubicación" },
  { value: "_adm", label: "Est. administrativo" },
  { value: "_fun", label: "Est. funcional" },
  { value: "_tipo", label: "Tipo" },
  { value: "_marca", label: "Fabricante" },
];
const leerGrupos = () => { try { const g = JSON.parse(localStorage.getItem("pref-veh-seguros-groupbys") || "[]"); return Array.isArray(g) ? g.filter((x) => SEG_GRUPOS.some((o) => o.value === x.field)) : []; } catch { return []; } };

export function SegurosPanel({ vehiculos = [], vehiculosApi, companiasOpciones = [], ubicaciones = [], agrupacion = null }) {
  const [groupBys, setGroupBysRaw] = useState(leerGrupos);
  const setGroupBys = (g) => { setGroupBysRaw(g); try { localStorage.setItem("pref-veh-seguros-groupbys", JSON.stringify(g)); } catch { /* */ } };
  const [collapsed, setCollapsed] = useState(new Set());
  const [anchos, setAnchos] = useState(() => { try { return JSON.parse(localStorage.getItem("colw-veh-seguros") || "{}"); } catch { return {}; } });
  const anchoCol = (k, def) => anchos[k] || def;
  const empezarResize = (k, def, e) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = anchoCol(k, def);
    const mover = (ev) => setAnchos((a) => ({ ...a, [k]: Math.max(60, Math.round(w0 + ev.clientX - x0)) }));
    const soltar = () => {
      document.removeEventListener("mousemove", mover); document.removeEventListener("mouseup", soltar);
      setAnchos((a) => { try { localStorage.setItem("colw-veh-seguros", JSON.stringify(a)); } catch { /* */ } return a; });
    };
    document.addEventListener("mousemove", mover); document.addEventListener("mouseup", soltar);
  };
  const toggleGroup = (path) => setCollapsed((prev) => { const n = new Set(prev); n.has(path) ? n.delete(path) : n.add(path); return n; });
  const [polizas, setPolizas] = useState([]);
  const [anios, setAnios] = useState([]);
  const [anioBase, setAnioBase] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [cias, setCias] = useState([]);
  const [estadoF, setEstadoF] = useState("");
  const [buscar, setBuscar] = useState("");
  const [sel, setSel] = useState(new Set());
  const [aviso, setAviso] = useState(null);
  const [trabajando, setTrabajando] = useState("");
  const [importar, setImportar] = useState(false);
  const objetivo = (anioBase || new Date().getFullYear()) + 1;
  const nombreUbic = (c) => ubicaciones.find((u) => u.codigo === c)?.nombre || c || "";

  const cargar = async () => {
    setCargando(true);
    const { data: as } = await supabase.from("vehiculo_polizas").select("anio");
    const lista = [...new Set((as || []).map((x) => x.anio))].sort((a, b) => b - a);
    setAnios(lista);
    const base = anioBase || lista[0] || new Date().getFullYear();
    if (!anioBase) setAnioBase(base);
    const { data } = await supabase.from("vehiculo_polizas").select("*").eq("anio", base).order("compania").order("poliza");
    setPolizas(data || []);
    setCargando(false);
  };
  useEffect(() => { cargar(); }, [anioBase]);

  const vehPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const polPorVeh = useMemo(() => {
    const m = new Map();
    polizas.forEach((p) => { if (p.vehiculo_id) { if (!m.has(p.vehiculo_id)) m.set(p.vehiculo_id, []); m.get(p.vehiculo_id).push(p); } });
    return m;
  }, [polizas]);

  const filas = useMemo(() => {
    const ids = new Set([...polPorVeh.keys(), ...vehiculos.filter((v) => v.seguro_renovar_anio === objetivo || v.seguro_no_renovar_anio === objetivo).map((v) => v.id)]);
    return [...ids].map((id) => vehPorId.get(id)).filter(Boolean).map((v) => {
      const ps = polPorVeh.get(v.id) || [];
      const ren = v.seguro_renovar_anio === objetivo, no = v.seguro_no_renovar_anio === objetivo;
      const estado = ren ? (ps.length ? "renueva" : "alta") : no ? "no_renovar" : "pendiente";
      return { v, ps, estado, prima: ps.reduce((s, p) => s + (Number(p.prima) || 0), 0), sugerencia: estado === "pendiente" ? (sugiereBaja(v) ? "no_renovar" : null) : null };
    }).sort((a, b) => String(a.v.no_economico).localeCompare(String(b.v.no_economico)));
  }, [polPorVeh, vehiculos, vehPorId, objetivo]);

  const sinUnidad = polizas.filter((p) => !p.vehiculo_id || !vehPorId.has(p.vehiculo_id));
  const deCia = (c) => !cias.length || cias.includes(c);
  const q = buscar.trim().toUpperCase();
  const visibles = filas.filter((f) => deCia(f.v.compania) && (!estadoF || f.estado === estadoF)
    && (!q || [f.v.no_economico, f.v.placas, f.v.vin, unidadTxt(f.v), ...f.ps.map((p) => p.poliza)].some((x) => String(x || "").toUpperCase().includes(q))));
  const filasCia = filas.filter((f) => deCia(f.v.compania));
  const cuenta = (e) => filasCia.filter((f) => f.estado === e).length;
  const polCia = polizas.filter((p) => deCia(p.compania));

  const decidir = async (lista, decision) => {
    setTrabajando("Guardando…"); setAviso(null);
    let ok = 0; const fallas = [];
    for (const v of lista) {
      const patch = {
        seguro_renovar_anio: decision === "renovar" ? objetivo : (v.seguro_renovar_anio === objetivo ? null : v.seguro_renovar_anio ?? null),
        seguro_no_renovar_anio: decision === "no_renovar" ? objetivo : (v.seguro_no_renovar_anio === objetivo ? null : v.seguro_no_renovar_anio ?? null),
      };
      try { await vehiculosApi.update(v.id, patch); ok++; } catch (e) { fallas.push(`${v.no_economico}: ${e.message || e}`); }
    }
    setTrabajando(""); setSel(new Set());
    setAviso({ tono: fallas.length ? "red" : "teal", texto: `${ok} unidad(es) actualizadas.${fallas.length ? ` Con error: ${fallas.slice(0, 3).join("; ")}` : ""}` });
  };
  const actualizarPoliza = async (p, patch) => {
    const { error } = await supabase.from("vehiculo_polizas").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) { alert(error.message); return; }
    setPolizas((ps) => ps.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
  };

  const exportar = async () => {
    setTrabajando("Armando el Excel…");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const hoja = (nombre, cols, rows) => {
        const ws = wb.addWorksheet(nombre, { views: [{ state: "frozen", ySplit: 1 }] });
        ws.columns = cols.map(([header, key, width, fmt]) => ({ header, key, width, style: fmt ? { numFmt: fmt } : {} }));
        ws.getRow(1).font = { bold: true };
        rows.forEach((r) => ws.addRow(r));
        if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
        return ws;
      };
      const $ = '"$"#,##0.00';
      const base = (f) => {
        const p = f.ps[0] || {};
        return { eco: f.v.no_economico, cia: f.v.compania, tipo: f.v.tipo, marca: f.v.fabricante, modelo: f.v.modelo, anio: f.v.anio || p.anio_unidad,
          placas: f.v.placas, serie: f.v.vin || p.serie, motor: f.v.no_motor || p.motor, ubic: nombreUbic(f.v.ubicacion),
          estatus: [f.v.estatus_administrativo, f.v.estatus_funcional, f.v.estatus_operacional].filter(Boolean).join(" / "),
          poliza: f.ps.map((x) => x.poliza).join(", "), carga: p.carga, prima: f.prima || null, mov: ESTADOS[f.estado].label };
      };
      const COLS = [["No. económico", "eco", 14], ["Compañía", "cia", 10], ["Tipo", "tipo", 14], ["Marca", "marca", 14], ["Modelo", "modelo", 20], ["Año", "anio", 7],
        ["Placas", "placas", 13], ["Serie", "serie", 22], ["Motor", "motor", 18], ["Ubicación", "ubic", 16], ["Estatus en la app", "estatus", 34],
        [`Póliza ${anioBase}`, "poliza", 15], ["Carga", "carga", 30], [`Prima ${anioBase}`, "prima", 14, $], ["Movimiento", "mov", 12]];
      const asegurar = filasCia.filter((f) => f.estado === "renueva" || f.estado === "alta");
      const equiposRen = polCia.filter((p) => (!p.vehiculo_id || !vehPorId.has(p.vehiculo_id)) && p.decision === "renovar");
      // Resumen
      const ws = wb.addWorksheet("Resumen");
      ws.addRow([`Seguros de la flotilla: asegurado ${anioBase} vs. a asegurar ${objetivo}`]).font = { bold: true, size: 13 };
      ws.addRow([]);
      const cab = ws.addRow(["Compañía", `Pólizas ${anioBase}`, `Prima ${anioBase}`, `Asegurar ${objetivo}`, "Renuevan", "Altas nuevas", "Equipos a renovar", "No renovar", "Por decidir", "Pólizas sin unidad"]);
      cab.font = { bold: true };
      const ciasR = [...new Set([...filasCia.map((f) => f.v.compania), ...polCia.map((p) => p.compania)])].filter(Boolean).sort();
      ciasR.forEach((c) => {
        const fc = filasCia.filter((f) => f.v.compania === c), pc = polCia.filter((p) => p.compania === c);
        ws.addRow([c, pc.length, pc.reduce((s, p) => s + (Number(p.prima) || 0), 0),
          fc.filter((f) => f.estado === "renueva" || f.estado === "alta").length + equiposRen.filter((p) => p.compania === c).length,
          fc.filter((f) => f.estado === "renueva").length, fc.filter((f) => f.estado === "alta").length, equiposRen.filter((p) => p.compania === c).length,
          fc.filter((f) => f.estado === "no_renovar").length, fc.filter((f) => f.estado === "pendiente").length,
          pc.filter((p) => !p.vehiculo_id || !vehPorId.has(p.vehiculo_id)).length]);
      });
      ws.getColumn(3).numFmt = $;
      ws.columns.forEach((c, i) => { c.width = i === 0 ? 12 : 16; });
      if (cuenta("pendiente")) ws.addRow([]).getCell(1);
      if (cuenta("pendiente")) ws.addRow([`Ojo: ${cuenta("pendiente")} unidad(es) asegurada(s) en ${anioBase} siguen por decidir (hoja Por decidir).`]).font = { color: { argb: "FFB45309" } };
      hoja(`Asegurar ${objetivo}`, COLS, asegurar.map(base));
      if (equiposRen.length) hoja("Equipos a renovar", [["Compañía", "compania", 10], [`Póliza ${anioBase}`, "poliza", 15], ["Equipo", "descripcion", 30], ["Año", "anio_unidad", 7], ["Serie", "serie", 22], [`Prima ${anioBase}`, "prima", 14, $]], equiposRen);
      hoja("No renovar", COLS, filasCia.filter((f) => f.estado === "no_renovar").map(base));
      hoja("Por decidir", [...COLS, ["Sugerencia", "sug", 16]], filasCia.filter((f) => f.estado === "pendiente").map((f) => ({ ...base(f), sug: f.sugerencia === "no_renovar" ? "No renovar" : "" })));
      hoja("Pólizas sin unidad", [["Compañía", "compania", 10], ["Póliza", "poliza", 15], ["Auto", "descripcion", 30], ["Año", "anio_unidad", 7], ["Serie", "serie", 22], ["Motor", "motor", 18], ["Prima", "prima", 14, $], ["Equipo", "eq", 8], ["Decisión", "dec", 12]],
        polCia.filter((p) => !p.vehiculo_id || !vehPorId.has(p.vehiculo_id)).map((p) => ({ ...p, eq: p.es_equipo ? "Sí" : "", dec: p.decision === "renovar" ? "Renovar" : p.decision === "no_renovar" ? "No renovar" : "" })));
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      a.download = `Seguros flotilla ${anioBase} vs ${objetivo}${cias.length ? " " + cias.join("-") : ""}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { alert("No se pudo armar el Excel: " + (e.message || e)); }
    setTrabajando("");
  };

  const seleccionadas = visibles.filter((f) => sel.has(f.v.id)).map((f) => f.v);
  const usaGrupos = !!(agrupacion && groupBys.length);
  const agrupado = useMemo(() => (usaGrupos
    ? agrupacion.agruparRows(visibles.map((f) => ({ ...f, id: f.v.id, compania: f.v.compania, _estado: ESTADOS[f.estado].label, _ubic: nombreUbic(f.v.ubicacion),
        _adm: f.v.estatus_administrativo, _fun: f.v.estatus_funcional, _tipo: f.v.tipo, _marca: f.v.fabricante, moneda: "MXP" })), groupBys, "prima")
    : null), [usaGrupos, visibles, groupBys]);
  const sugeridasBaja = filasCia.filter((f) => f.sugerencia === "no_renovar").map((f) => f.v);
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const vehDeCia = (c) => vehiculos.filter((v) => !c || v.compania === c).sort((a, b) => String(a.no_economico).localeCompare(String(b.no_economico)));

  const filaSeg = (f) => (
                <tr key={f.v.id}>
                  <td style={tdStyle}><input type="checkbox" checked={sel.has(f.v.id)} onChange={() => toggle(f.v.id)} /></td>
                  <td style={{ ...tdStyle, fontFamily: T.fontMono, fontWeight: 600, whiteSpace: "nowrap" }}>{f.v.no_economico}<div style={{ fontFamily: T.fontUI, fontWeight: 400, fontSize: 11, color: T.textFaint }}>{f.v.compania}</div></td>
                  <td style={tdStyle}>{unidadTxt(f.v) || f.ps[0]?.descripcion || "—"}</td>
                  <td style={{ ...tdStyle, fontFamily: T.fontMono, fontSize: 11 }}>{f.v.placas || "—"}<div style={{ color: T.textFaint }}>{f.v.vin || f.ps[0]?.serie || ""}</div></td>
                  <td style={tdStyle}>{nombreUbic(f.v.ubicacion) || "—"}</td>
                  <td style={{ ...tdStyle, fontSize: 11 }}>{[f.v.estatus_administrativo, f.v.estatus_funcional, f.v.estatus_operacional].filter(Boolean).join(" / ")}</td>
                  <td style={{ ...tdStyle, fontSize: 11 }}>{f.ps.length ? f.ps.map((p) => <div key={p.id}>{p.poliza}{p.ligada_por && p.ligada_por !== "serie" ? <span style={{ color: T.textFaint }}> · {p.ligada_por}</span> : null}</div>) : <span style={{ color: T.textFaint }}>sin póliza</span>}</td>
                  <td style={{ ...tdStyle, textAlign: "right", fontFamily: T.fontMono, whiteSpace: "nowrap" }}>{f.prima ? money(f.prima) : "—"}</td>
                  <td style={tdStyle}><Pill tone={ESTADOS[f.estado].tono}>{ESTADOS[f.estado].label}</Pill>
                    {f.sugerencia === "no_renovar" && <div style={{ fontSize: 10.5, color: T.amber, marginTop: 2 }}>sugerido: no renovar</div>}</td>
                  <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                    <Button variant={f.estado === "renueva" || f.estado === "alta" ? "primary" : "ghost"} style={{ padding: "3px 8px", fontSize: 11.5 }} disabled={!!trabajando}
                      onClick={() => decidir([f.v], "renovar")}>Renovar</Button>{" "}
                    <Button variant={f.estado === "no_renovar" ? "primary" : "ghost"} style={{ padding: "3px 8px", fontSize: 11.5 }} disabled={!!trabajando}
                      onClick={() => decidir([f.v], "no_renovar")}>No</Button>
                  </td>
                </tr>
  );

  if (cargando && !polizas.length) return <div style={{ color: T.textDim, padding: 20 }}>Cargando pólizas…</div>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 12.5, color: T.textDim }}>Pólizas</span>
        <Select value={anioBase || ""} onChange={(e) => { setAnioBase(Number(e.target.value)); setSel(new Set()); }}>
          {(anios.length ? anios : [anioBase]).map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
        <span style={{ fontSize: 12.5, color: T.textDim }}>→ a asegurar <b style={{ color: T.text }}>{objetivo}</b></span>
        <div style={{ display: "flex", gap: 4, marginLeft: 8 }}>
          {companiasOpciones.map((c) => (
            <button key={c} type="button" onClick={() => setCias((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [...xs, c]))}
              style={{ padding: "4px 10px", borderRadius: 14, fontSize: 12, cursor: "pointer", fontFamily: T.fontUI,
                border: `1px solid ${cias.includes(c) ? T.accent : T.border}`, background: cias.includes(c) ? T.accent : "transparent",
                color: cias.includes(c) ? T.onAccent : T.textDim }}>{c}</button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <Button variant="ghost" onClick={() => setImportar(true)}>Importar pólizas (Excel)</Button>
        <Button onClick={exportar} disabled={!!trabajando}>{trabajando || "Listado final (Excel)"}</Button>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <KpiCard label={`Pólizas ${anioBase}`} value={`${polCia.length} · ${money(polCia.reduce((s, p) => s + (Number(p.prima) || 0), 0))}`} />
        <KpiCard label={`A asegurar ${objetivo}`} value={cuenta("renueva") + cuenta("alta") + polCia.filter((p) => (!p.vehiculo_id || !vehPorId.has(p.vehiculo_id)) && p.decision === "renovar").length} accent={T.teal} />
        <KpiCard label="Renuevan" value={cuenta("renueva")} />
        <KpiCard label="Altas nuevas" value={cuenta("alta")} />
        <KpiCard label="No renovar" value={cuenta("no_renovar")} accent={T.red} />
        <KpiCard label="Por decidir" value={cuenta("pendiente")} accent={cuenta("pendiente") ? T.amber : T.text} />
        <KpiCard label="Pólizas sin unidad" value={sinUnidad.filter((p) => deCia(p.compania)).length} accent={T.amber} />
      </div>

      {aviso && <div style={{ fontSize: 12.5, color: aviso.tono === "red" ? T.red : T.green }}>{aviso.texto}</div>}

      <Panel title={`Unidades: ${anioBase} → ${objetivo}`}
        subtitle={`Las aseguradas en ${anioBase} y las marcadas para ${objetivo}. Decide cada una con Renovar o No renovar; el listado final toma las que renuevan y las altas nuevas.`}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          {[["", `Todas (${filasCia.length})`], ...Object.entries(ESTADOS).map(([k, e]) => [k, `${e.label} (${cuenta(k)})`])].map(([k, l]) => (
            <button key={k || "todas"} type="button" onClick={() => setEstadoF(k)}
              style={{ padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer", fontFamily: T.fontUI,
                border: `1px solid ${estadoF === k ? T.accent : T.border}`, background: estadoF === k ? T.accent : "transparent", color: estadoF === k ? T.onAccent : T.textDim }}>{l}</button>
          ))}
          <TextInput value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar económico, placas, serie, póliza…" style={{ width: 260 }} />
          {agrupacion && (
            <agrupacion.GroupByControl options={SEG_GRUPOS} value={groupBys}
              onChange={(v) => { setGroupBys(v); setCollapsed(new Set()); }}
              maxLevels={3} groupedTree={agrupado} collapsed={collapsed} setCollapsed={setCollapsed} />
          )}
          {usaGrupos && <Button variant="ghost" onClick={() => setCollapsed(new Set(agrupacion.collectGroupPaths(agrupado)))}>Contraer todo</Button>}
          <div style={{ flex: 1 }} />
          {seleccionadas.length > 0 ? (
            <>
              <span style={{ fontSize: 12, color: T.textDim }}>{seleccionadas.length} seleccionada(s)</span>
              <Button variant="ghost" disabled={!!trabajando} onClick={() => decidir(seleccionadas, "renovar")}>Renovar</Button>
              <Button variant="ghost" disabled={!!trabajando} onClick={() => decidir(seleccionadas, "no_renovar")}>No renovar</Button>
              <Button variant="ghost" disabled={!!trabajando} onClick={() => decidir(seleccionadas, null)}>Quitar decisión</Button>
            </>
          ) : sugeridasBaja.length > 0 && (
            <Button variant="ghost" disabled={!!trabajando} title="Las por decidir que en la app están fuera de servicio, no encontradas o vendidas"
              onClick={() => { if (window.confirm(`¿Marcar ${sugeridasBaja.length} unidad(es) como No renovar ${objetivo}?\n\n${sugeridasBaja.map((v) => v.no_economico).join(", ")}`)) decidir(sugeridasBaja, "no_renovar"); }}>
              No renovar las {sugeridasBaja.length} sugeridas
            </Button>
          )}
        </div>
        {!visibles.length ? <EmptyState title="Sin unidades" body="Nada coincide con los filtros." /> : (
          <div style={{ overflow: "auto", maxHeight: "65vh" }}>
            <table style={{ ...tableStyle, fontSize: 12, tableLayout: "fixed", width: 32 + COLS_SEG.reduce((t, [k, , d]) => t + anchoCol(k, d), 0) }}>
              <colgroup><col style={{ width: 32 }} />{COLS_SEG.map(([k, , d]) => <col key={k} style={{ width: anchoCol(k, d) }} />)}</colgroup>
              <thead><tr>
                <th style={{ ...thStyle, position: "sticky", top: 0, background: T.panel, zIndex: 1 }}>
                  <input type="checkbox" checked={visibles.length > 0 && visibles.every((f) => sel.has(f.v.id))}
                    onChange={(e) => setSel(e.target.checked ? new Set(visibles.map((f) => f.v.id)) : new Set())} />
                </th>
                {COLS_SEG.map(([k, h, d]) => (
                  <th key={k} style={{ ...thStyle, position: "sticky", top: 0, background: T.panel, zIndex: 1 }}>
                    {k === "poliza" ? `Póliza ${anioBase}` : h}
                    <span onMouseDown={(e) => empezarResize(k, d, e)} title="Arrastra para cambiar el ancho"
                      style={{ position: "absolute", right: -3, top: 0, bottom: 0, width: 7, cursor: "col-resize", zIndex: 2 }} />
                  </th>
                ))}
              </tr></thead>
              <tbody>{usaGrupos
                ? agrupacion.buildGroupedTrs(agrupado, "", collapsed, toggleGroup, 10, 0, (f) => filaSeg(f),
                    Object.fromEntries(SEG_GRUPOS.map((o) => [o.value, o.label])))
                : visibles.map((f) => filaSeg(f))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={`Pólizas ${anioBase} sin unidad (${sinUnidad.filter((p) => deCia(p.compania)).length})`}
        subtitle="Su serie y motor no coinciden con ninguna unidad de la app. Lígalas a la unidad correcta, o márcalas como equipo (grúa, etc.) y decide si se renuevan.">
        {!sinUnidad.filter((p) => deCia(p.compania)).length ? <div style={{ fontSize: 12.5, color: T.textFaint }}>Todas las pólizas están ligadas.</div> : (
          <div style={{ overflow: "auto" }}>
            <table style={{ ...tableStyle, fontSize: 12 }}>
              <thead><tr>{["Póliza", "Auto", "Serie / motor", "Prima", "Ligar a la unidad", "Equipo", "Decisión"].map((h) => <th key={h} style={thStyle}>{h}</th>)}</tr></thead>
              <tbody>{sinUnidad.filter((p) => deCia(p.compania)).map((p) => (
                <tr key={p.id}>
                  <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{p.poliza}<div style={{ fontSize: 11, color: T.textFaint }}>{p.compania}</div></td>
                  <td style={tdStyle}>{p.descripcion} {p.anio_unidad}</td>
                  <td style={{ ...tdStyle, fontFamily: T.fontMono, fontSize: 11 }}>{p.serie}<div style={{ color: T.textFaint }}>{p.motor}</div></td>
                  <td style={{ ...tdStyle, textAlign: "right", fontFamily: T.fontMono }}>{p.prima != null ? money(p.prima) : "—"}</td>
                  <td style={tdStyle}>
                    <Select value="" disabled={p.es_equipo} onChange={(e) => e.target.value && actualizarPoliza(p, { vehiculo_id: e.target.value, ligada_por: "manual" })} style={{ fontSize: 11.5, maxWidth: 230 }}>
                      <option value="">— Elegir unidad de {p.compania} —</option>
                      {vehDeCia(p.compania).map((v) => <option key={v.id} value={v.id}>{v.no_economico} · {unidadTxt(v)} · {v.placas || "s/placas"}</option>)}
                    </Select>
                  </td>
                  <td style={tdStyle}><input type="checkbox" checked={!!p.es_equipo} onChange={(e) => actualizarPoliza(p, { es_equipo: e.target.checked })} /></td>
                  <td style={tdStyle}>
                    <Select value={p.decision || ""} onChange={(e) => actualizarPoliza(p, { decision: e.target.value || null })} style={{ fontSize: 11.5 }}>
                      <option value="">Por decidir</option><option value="renovar">Renovar</option><option value="no_renovar">No renovar</option>
                    </Select>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      {importar && (
        <ImportarPolizasModal companias={companiasOpciones.filter((c) => ["OSB", "CTM", "ISE", "CT"].includes(c))} vehiculos={vehiculos}
          anioDefecto={anioBase || new Date().getFullYear()} onClose={() => setImportar(false)}
          onListo={(txt) => { setImportar(false); setAviso({ tono: "teal", texto: txt }); cargar(); }} />
      )}
    </div>
  );
}
