/* v3.53.0 — Carpetas de Programaciones de Pago en Google Drive.
   La app no habla con Google directamente: llama a la función de Supabase
   "drive-programaciones", que arma la ruta
     raíz / [AAAA desde 2027] / MM-MES / DDMMAA / Región / 00000-PROVEEDOR / Concepto
   crea lo que falte, liga la carpeta a la transacción y copia sus archivos.
   Por ahora solo las compañías con raíz configurada (OSB, piloto). */
import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { T } from "../base/tema";
import { Button, TextInput } from "../base/ui";

export async function invocarDrive(body) {
  const { data, error } = await supabase.functions.invoke("drive-programaciones", { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* se ignora */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

// Qué compañías tienen raíz de Programaciones (se lee una vez por sesión).
let raicesPromesa = null;
export function companiasConDrive() {
  if (!raicesPromesa) {
    raicesPromesa = supabase.from("solicitudes_parametros").select("unidad, drive_prog_raiz")
      .then(({ data }) => new Set((data || []).filter((r) => r.drive_prog_raiz).map((r) => r.unidad)))
      .catch(() => { raicesPromesa = null; return new Set(); });
  }
  return raicesPromesa;
}

/* Para el Reporte con Folio: una por una (cada llamada es corta y así se ve
   el avance); las que fallan no detienen las demás. */
export async function sincronizarCarpetas(ids, alAvanzar) {
  const res = { total: ids.length, hechas: 0, ok: 0, fallas: [] };
  for (const id of ids) {
    try { await invocarDrive({ accion: "sincronizar", transaccion_id: id }); res.ok++; }
    catch (e) { res.fallas.push({ id, error: e.message || String(e) }); }
    res.hechas++;
    alAvanzar?.({ ...res });
  }
  return res;
}

/* Recuadro en el detalle de la transacción. */
export function CarpetaDrivePanel({ transaccion }) {
  const t = transaccion;
  const [habilitada, setHabilitada] = useState(false);
  const [carpeta, setCarpeta] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [trabajando, setTrabajando] = useState("");
  const [aviso, setAviso] = useState(null);
  const [ligando, setLigando] = useState(false);
  const [liga, setLiga] = useState("");
  const [candidatas, setCandidatas] = useState(null);
  const [copiarAlLigar, setCopiarAlLigar] = useState(true);

  const leer = async () => {
    const { data } = await supabase.from("drive_prog_carpetas").select("*").eq("transaccion_id", t.id).maybeSingle();
    setCarpeta(data || null);
  };
  useEffect(() => {
    let vivo = true;
    (async () => {
      const con = await companiasConDrive();
      if (!vivo) return;
      const ok = con.has(t.unidad_detectada);
      setHabilitada(ok);
      if (ok) await leer();
      if (vivo) setCargando(false);
    })();
    return () => { vivo = false; };
  }, [t.id, t.unidad_detectada]);

  if (!habilitada || cargando) return null;

  const resumen = (r) => {
    const partes = [];
    if (r.nueva) partes.push("carpeta creada");
    partes.push(r.copiados?.length ? `${r.copiados.length} archivo(s) copiado(s)` : "sin archivos nuevos que copiar");
    if (r.pendientes?.length) partes.push(`${r.pendientes.length} todavía sin subir a Drive`);
    return { tono: r.errores?.length ? "amber" : "ok", texto: partes.join(" · ") + (r.errores?.length ? `. No se pudo copiar: ${r.errores.join("; ")}` : ".") };
  };
  const correr = async (etiqueta, fn) => {
    setTrabajando(etiqueta); setAviso(null);
    try { const r = await fn(); if (r) setAviso(resumen(r)); await leer(); }
    catch (e) { setAviso({ tono: "red", texto: e.message || String(e) }); }
    finally { setTrabajando(""); }
  };
  const verCandidatas = async () => {
    setLigando(true); setCandidatas(null);
    try { setCandidatas(await invocarDrive({ accion: "candidatas", transaccion_id: t.id })); }
    catch (e) { setCandidatas({ error: e.message }); }
  };
  const ligar = (valor) => correr("Ligando…", async () => {
    const r = await invocarDrive({ accion: "ligar", transaccion_id: t.id, carpeta: valor, copiar: copiarAlLigar });
    setLigando(false); setLiga(""); return r;
  });
  /* v3.63.0: quitar la liga (la carpeta y sus archivos se quedan en Drive). */
  const desligar = () => {
    if (!window.confirm("¿Quitar la liga de esta transacción con su carpeta de Drive?\n\nLa carpeta y sus archivos NO se borran de Drive; solo deja de estar ligada aquí.")) return;
    correr("Quitando…", async () => {
      const { error: e1 } = await supabase.from("drive_prog_carpetas").delete().eq("transaccion_id", t.id).select();
      if (e1) throw e1;
      await supabase.from("drive_prog_archivos").delete().eq("transaccion_id", t.id);
      setLigando(false);
      setAviso({ tono: "ok", texto: "Liga quitada. Puedes crear la carpeta otra vez o ligar otra." });
      return null;
    });
  };

  const colorAviso = aviso?.tono === "red" ? T.red : aviso?.tono === "amber" ? T.amberDim : T.green || T.textDim;
  return (
    <div style={{ background: T.panelAlt, border: `1px solid ${T.borderSoft}`, borderRadius: 8, padding: "10px 13px", marginBottom: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 12.5, fontWeight: 700 }}>Carpeta en Drive</span>
        <span style={{ fontSize: 11.5, color: T.textDim, flex: 1, minWidth: 200, wordBreak: "break-word" }}>
          {carpeta ? (carpeta.ruta || "Ligada") : "Todavía no tiene carpeta en Programaciones de Pago."}
          {carpeta?.origen === "ligada" && <i> (ligada a mano)</i>}
        </span>
        {carpeta && (
          <a href={carpeta.carpeta_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: T.accent, fontWeight: 600 }}>Abrir ↗</a>
        )}
        <Button type="button" variant="ghost" disabled={!!trabajando}
          onClick={() => correr(carpeta ? "Sincronizando…" : "Creando…", () => invocarDrive({ accion: "sincronizar", transaccion_id: t.id }))}>
          {trabajando || (carpeta ? "Sincronizar archivos" : "Crear carpeta")}
        </Button>
        <Button type="button" variant="ghost" disabled={!!trabajando} onClick={() => (ligando ? setLigando(false) : verCandidatas())}
          title={carpeta ? "Ligar esta transacción a otra carpeta (pegando su liga o eligiéndola)" : "Ligar una carpeta que ya existe en Drive"}>
          {ligando ? "Cancelar" : carpeta ? "Cambiar carpeta" : "Ligar carpeta existente"}
        </Button>
        {carpeta && !ligando && (
          <Button type="button" variant="ghost" disabled={!!trabajando} onClick={desligar} title="Quitar la liga (no borra nada en Drive)">Desligar</Button>
        )}
      </div>
      {aviso && <div style={{ fontSize: 11.5, color: colorAviso, marginTop: 6, lineHeight: 1.5 }}>{aviso.texto}</div>}
      {ligando && (
        <div style={{ marginTop: 10, borderTop: `1px solid ${T.borderSoft}`, paddingTop: 10 }}>
          {carpeta && (
            <div style={{ fontSize: 11.5, color: T.textDim, marginBottom: 6 }}>
              Ahora está ligada a <b>{carpeta.ruta || "una carpeta"}</b>. Elige otra o pega la liga de la carpeta correcta.
            </div>
          )}
          {!candidatas && <div style={{ fontSize: 11.5, color: T.textFaint }}>Buscando carpetas del proveedor en ese día y región…</div>}
          {candidatas?.error && <div style={{ fontSize: 11.5, color: T.red }}>{candidatas.error}</div>}
          {candidatas?.faltan?.length > 0 && (
            <div style={{ fontSize: 11.5, color: T.amberDim }}>Para buscar falta: {candidatas.faltan.join(", ")}. Puedes pegar la liga abajo.</div>
          )}
          {candidatas && !candidatas.error && !candidatas.faltan?.length && (
            <div style={{ fontSize: 11.5, color: T.textDim, marginBottom: 6 }}>
              {candidatas.carpetas.length
                ? <>Carpetas en <b>{candidatas.ruta}</b>:</>
                : <>No hay carpetas todavía en <b>{candidatas.ruta}</b>.</>}
            </div>
          )}
          {candidatas?.carpetas?.map((c) => (
            <div key={c.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, padding: "3px 0" }}>
              <span style={{ flex: 1 }}>📁 {c.nombre}</span>
              {c.ligada_a === t.id || c.id === carpeta?.carpeta_id
                ? <span style={{ fontSize: 11, color: T.accent }}>actual</span>
                : c.ligada_a
                  ? <span style={{ fontSize: 11, color: T.textFaint }}>ya ligada a otra transacción</span>
                  : <Button type="button" variant="ghost" disabled={!!trabajando} onClick={() => ligar(c.id)}>Ligar esta</Button>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
            <TextInput value={liga} onChange={(e) => setLiga(e.target.value)} placeholder="…o pega aquí la liga de la carpeta de Drive" style={{ flex: 1 }} />
            <Button type="button" disabled={!liga.trim() || !!trabajando} onClick={() => ligar(liga.trim())}>Ligar</Button>
          </div>
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5, color: T.textDim, marginTop: 8 }}>
            <input type="checkbox" checked={copiarAlLigar} onChange={(e) => setCopiarAlLigar(e.target.checked)} />
            Copiar a esa carpeta los archivos de la transacción (factura, XML, soportes…)
          </label>
        </div>
      )}
    </div>
  );
}

/* ======================================================================
   v3.54.0 — Escanear la carpeta de Programaciones y ligar lo que ya existe.
   La función solo lista Drive (mes por mes); el cruce con las transacciones
   se hace aquí, con las que la app ya tiene cargadas. Nada se liga sin que
   lo confirmes.
   ====================================================================== */
const normTxt = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const VACIAS = new Set(["sa", "de", "cv", "s", "c", "v", "rl", "sapi", "srl", "y", "la", "el", "los", "las", "del", "para", "por", "con"]);
const tokens = (s) => normTxt(s).split(" ").filter((w) => w.length > 1 && !VACIAS.has(w));
function parecido(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let c = 0; A.forEach((w) => { if (B.has(w)) c++; });
  return c / Math.min(A.size, B.size);
}
const fechaDeCarpeta = (nombre) => {
  const m = String(nombre || "").match(/(\d{2})(\d{2})(\d{2})/);
  return m ? `20${m[3]}-${m[2]}-${m[1]}` : null;
};

const RE_AUX = /^(im[aá]gen(es)?|fotos?|fotograf[ií]as?|evidencias?|xml|pdfs?|facturas?|soportes?|anexos?|docs?|documentos?|comprobantes?|cotizaci[oó]n(es)?)$/i;

function cruzar({ entradas, ligadas, transacciones, proveedores, gruposZona }) {
  const txLigadas = new Set(ligadas.map((l) => l.transaccion_id));
  const carpetasLigadas = new Set(ligadas.map((l) => l.carpeta_id));
  const provPorId = new Map(proveedores.map((p) => [p.id, p]));
  const grupoDe = (zona) => normTxt(gruposZona[String(zona || "").trim().toLowerCase()] || zona || "");
  const filas = [];
  for (const e of entradas) {
    const fecha = fechaDeCarpeta(e.dia);
    // "00002-CTM", "00002 CTM", "3181- GUSTAVO…", "REVISANDO (00325-ORACLE…)"
    const m = String(e.proveedor.nombre).match(/(\d{1,6})\s*[-\s]\s*([^)]*)/);
    const sae = m ? String(Number(m[1])) : "";
    const provNombre = m ? m[2].trim() : e.proveedor.nombre;
    const delDia = transacciones.filter((t) => !t.cancelada_en && t.dia === fecha && !txLigadas.has(t.id));
    const candidatos = delDia.filter((t) => {
      // Formato anterior sin nivel de región: no se filtra por región.
      const regionOk = !e.region || !t.zona || grupoDe(t.zona) === normTxt(e.region);
      const p = provPorId.get(t.proveedor_id);
      const saeTx = p?.id_sae ? String(Number(String(p.id_sae).replace(/\D/g, "")) || "") : "";
      const provOk = (sae && saeTx && sae === saeTx) || parecido(provNombre, p?.nombre || t.proveedor) >= 0.6;
      return regionOk && provOk;
    });
    /* v3.62.0: subcarpetas de apoyo ("Imagenes", "XML", "Facturas"…) no son
       transacciones: si todas son de apoyo, la carpeta del proveedor es la de la
       transacción; si hay de los dos tipos, las de apoyo se omiten. */
    const reales = e.subcarpetas.filter((s) => !RE_AUX.test(String(s.nombre).trim()));
    const hojas = reales.length
      ? reales.map((s) => ({ ...s, nivel: "transacción" }))
      : [{ id: e.proveedor.id, nombre: e.proveedor.nombre, url: e.proveedor.url, nivel: "proveedor" }];
    for (const h of hojas) {
      if (carpetasLigadas.has(h.id)) continue;
      const opciones = candidatos.map((t) => ({ t, score: h.nivel === "transacción" ? parecido(h.nombre, t.concepto_detallado) : 0 }))
        .sort((a, b) => b.score - a.score);
      let propuesta = null;
      if (opciones.length === 1) propuesta = opciones[0].t.id;
      else if (opciones.length > 1 && opciones[0].score >= 0.5 && opciones[0].score > (opciones[1]?.score || 0)) propuesta = opciones[0].t.id;
      filas.push({
        clave: h.id, carpeta: h, ruta: [e.dia, e.region, e.proveedor.nombre, h.nivel === "transacción" ? h.nombre : ""].filter(Boolean).join(" / "),
        fecha, mes: fecha ? fecha.slice(0, 7) : "", region: e.region, archivos: e.archivos, opciones, propuesta,
        sinSae: !sae, sinFecha: !fecha, revisando: /REVISANDO/i.test(e.proveedor.nombre),
        auxOmitidas: e.subcarpetas.length - reales.length,
      });
    }
  }
  return filas;
}

const fmtMonto = (t) => `$${(Number(t.importe) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t.moneda || "MXP"}`;

/* ======================================================================
   v3.55.0 — Árbol de "Programaciones de Pago <compañía>" en Drive.
   Se carga por niveles: cada carpeta lee su contenido al abrirla.
   ====================================================================== */
const fmtTam = (b) => (b == null ? "" : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const fmtMod = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "2-digit" }); };

/* v3.66.0 — Ligar a mano una carpeta del explorador con una transacción.
   Propone primero las del mismo día (DDMMAA de la ruta) y proveedor (número SAE). */
function LigarCarpetaModal({ unidad, carpeta, ruta, transacciones, proveedores, alCerrar, alLigar }) {
  const [texto, setTexto] = useState("");
  const [ligadas, setLigadas] = useState(null);
  const [elegida, setElegida] = useState("");
  const [copiar, setCopiar] = useState(true);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    supabase.from("drive_prog_carpetas").select("transaccion_id, carpeta_id, ruta").eq("unidad", unidad)
      .then(({ data }) => setLigadas(data || []));
  }, [unidad]);

  const nombres = [...ruta.map((x) => x.nombre), carpeta.nombre];
  const fecha = nombres.map(fechaDeCarpeta).find((f) => f && Number(f.slice(5, 7)) >= 1 && Number(f.slice(5, 7)) <= 12) || "";
  const provCarpeta = [...nombres].reverse().find((n) => /^\s*(REVISANDO\s*\(\s*)?\d{1,6}\s*[-\s]/i.test(n)) || "";
  const mSae = provCarpeta.match(/(\d{1,6})\s*[-\s]/);
  const sae = mSae ? String(Number(mSae[1])) : "";
  const provPorId = new Map(proveedores.map((p) => [p.id, p]));
  const yaDe = new Map((ligadas || []).map((l) => [l.transaccion_id, l]));
  const ligadaA = (ligadas || []).find((l) => l.carpeta_id === carpeta.id);

  const q = normTxt(texto);
  const lista = transacciones
    .filter((t) => t.unidad_detectada === unidad && !t.cancelada_en)
    .map((t) => {
      const p = provPorId.get(t.proveedor_id);
      const saeTx = p?.id_sae ? String(Number(String(p.id_sae).replace(/\D/g, "")) || "") : "";
      const mismoDia = !!fecha && t.dia === fecha;
      const mismoProv = !!sae && saeTx === sae;
      const score = (mismoDia ? 2 : 0) + (mismoProv ? 2 : 0) + parecido(carpeta.nombre, t.concepto_detallado);
      return { t, p, mismoDia, mismoProv, score };
    })
    .filter(({ t, p }) => !q || normTxt(`${t.folio_transaccion} ${t.concepto_detallado} ${p?.nombre || t.proveedor} ${t.dia}`).includes(q))
    .filter((x) => q || x.mismoDia || x.mismoProv)
    .sort((a, b) => b.score - a.score || String(b.t.dia || "").localeCompare(String(a.t.dia || "")))
    .slice(0, 60);

  const ligar = async () => {
    if (!elegida) return;
    setTrabajando(true); setError("");
    try {
      await invocarDrive({ accion: "ligar", transaccion_id: elegida, carpeta: carpeta.id, copiar });
      alLigar?.();
    } catch (e) { setError(e.message || String(e)); setTrabajando(false); }
  };
  const elegidaTx = lista.find((x) => x.t.id === elegida)?.t;
  const cambia = elegida && yaDe.get(elegida);

  return (
    <div onClick={alCerrar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 12, width: "min(760px, 100%)", maxHeight: "86vh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>🔗 Ligar carpeta a una transacción</div>
          <div style={{ fontSize: 12.5, color: T.textDim, marginTop: 4 }}>
            {nombres.join(" › ")}
          </div>
          {ligadaA && (
            <div style={{ fontSize: 12.5, color: T.amberDim, marginTop: 6 }}>
              Esta carpeta ya está ligada a otra transacción. Primero quítale la liga desde esa transacción.
            </div>
          )}
          <TextInput value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
            placeholder="Buscar por folio, concepto o proveedor…" style={{ width: "100%", marginTop: 10, fontSize: 14, padding: "8px 10px" }} />
          {!texto && (
            <div style={{ fontSize: 12, color: T.textFaint, marginTop: 6 }}>
              {fecha || sae
                ? <>Sugeridas: {fecha && <>día <b>{fecha}</b></>}{fecha && sae && " y/o "}{sae && <>proveedor SAE <b>{sae}</b></>}. Escribe para buscar en todas.</>
                : "No pude deducir día ni proveedor por la ruta: escribe para buscar."}
            </div>
          )}
        </div>
        <div style={{ overflowY: "auto", padding: 8, flex: 1 }}>
          {ligadas === null && <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>Cargando…</div>}
          {ligadas !== null && !lista.length && <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>Sin transacciones que coincidan.</div>}
          {ligadas !== null && lista.map(({ t, p, mismoDia, mismoProv }) => {
            const ya = yaDe.get(t.id);
            const sel = elegida === t.id;
            return (
              <label key={t.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 10px", borderRadius: 8, cursor: "pointer",
                       borderBottom: `1px solid ${T.borderSoft}`, background: sel ? `${T.accent}1f` : "transparent" }}>
                <input type="radio" name="tx-ligar" checked={sel} onChange={() => setElegida(t.id)} style={{ marginTop: 4 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {t.folio_transaccion || "(sin folio)"} · <span style={{ fontWeight: 400 }}>{t.concepto_detallado || "sin concepto"}</span>
                  </div>
                  <div style={{ fontSize: 12, color: T.textFaint, display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                    <span style={{ color: mismoProv ? T.green : undefined }}>{p?.nombre || t.proveedor || "sin proveedor"}</span>
                    <span style={{ color: mismoDia ? T.green : undefined }}>· {t.dia || "sin día"}</span>
                    <span>· {fmtMonto(t)}</span>
                    {ya && <span style={{ color: T.amberDim }}>· ya tiene carpeta: {ya.ruta || "otra"}</span>}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
        <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ fontSize: 12.5, color: T.textDim, display: "flex", gap: 6, alignItems: "center", flex: 1, minWidth: 220 }}>
            <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
            Copiar a la carpeta los archivos de la transacción (factura, XML, soportes…)
          </label>
          {error && <div style={{ fontSize: 12.5, color: T.red, width: "100%" }}>{error}</div>}
          {cambia && <div style={{ fontSize: 12, color: T.amberDim, width: "100%" }}>{elegidaTx?.folio_transaccion} ya estaba ligada a otra carpeta: la liga se moverá a esta (la otra carpeta no se borra).</div>}
          <Button variant="ghost" onClick={alCerrar} disabled={trabajando}>Cancelar</Button>
          <Button onClick={ligar} disabled={!elegida || trabajando || !!ligadaA}>{trabajando ? "Ligando…" : "Ligar"}</Button>
        </div>
      </div>
    </div>
  );
}

function ArbolDrive({ unidad, transacciones = [], proveedores = [] }) {
  /* v3.65.0 — Explorador de dos paneles: a la izquierda las carpetas (árbol), a la derecha
     el contenido de la carpeta elegida, con ruta, buscador y zona para soltar archivos. */
  const [nodos, setNodos] = useState({});          // carpeta_id ("raiz" para la raíz) -> { cargando, items, error }
  const [abiertas, setAbiertas] = useState(() => new Set());
  const [raiz, setRaiz] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [ruta, setRuta] = useState([]);            // [{ id, nombre }] desde la raíz (sin incluirla) hasta la carpeta actual
  const [marcado, setMarcado] = useState(null);    // archivo resaltado al llegar desde la búsqueda
  const [ligarCarpeta, setLigarCarpeta] = useState(null); // { carpeta, ruta, recargar }
  const actual = ruta.length ? ruta[ruta.length - 1].id : "raiz";

  const cargar = async (id) => {
    const k = id || "raiz";
    setNodos((p) => ({ ...p, [k]: { ...(p[k] || {}), cargando: true, error: "" } }));
    try {
      const r = await invocarDrive({ accion: "listar", unidad, carpeta: id === "raiz" ? "" : (id || "") });
      if (k === "raiz") setRaiz(r.carpeta_id);
      setNodos((p) => ({ ...p, [k]: { cargando: false, items: r.items, error: "" } }));
    } catch (e) {
      setNodos((p) => ({ ...p, [k]: { cargando: false, items: p[k]?.items || null, error: e.message || String(e) } }));
    }
  };
  useEffect(() => { setNodos({}); setAbiertas(new Set()); setRaiz(null); setRuta([]); setMarcado(null); cargar("raiz"); }, [unidad, recarga]);

  const irA = (nuevaRuta, archivoId = null) => {
    setRuta(nuevaRuta);
    setMarcado(archivoId);
    setAbiertas((prev) => { const n = new Set(prev); nuevaRuta.forEach((x) => n.add(x.id)); return n; });
    for (const x of nuevaRuta) if (!nodos[x.id]?.items && !nodos[x.id]?.cargando) cargar(x.id);
    if (!nuevaRuta.length && !nodos.raiz?.items) cargar("raiz");
  };

  /* Subir archivos (botón o arrastrar sobre una carpeta o sobre el panel derecho). */
  const [subiendo, setSubiendo] = useState({});
  const [arrastre, setArrastre] = useState(null);
  const inputRef = useRef(null);
  const destinoRef = useRef(null);
  const MAX_MB = 20;
  const aBase64 = (f) => new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => mal(new Error(`No se pudo leer ${f.name}`));
    r.readAsDataURL(f);
  });
  const idReal = (id) => (id === "raiz" ? raiz : id);
  const subirA = async (id, archivos) => {
    const lista = [...(archivos || [])];
    const destino = idReal(id);
    if (!destino || !lista.length) return;
    const buenos = lista.filter((f) => f.size <= MAX_MB * 1048576);
    const fallas = lista.filter((f) => f.size > MAX_MB * 1048576).map((f) => `${f.name}: pesa más de ${MAX_MB} MB`);
    let hechos = 0;
    for (const f of buenos) {
      setSubiendo((p) => ({ ...p, [id]: `Subiendo ${hechos + 1} de ${buenos.length}: ${f.name}…` }));
      try {
        await invocarDrive({ accion: "subir", unidad, carpeta: destino, nombre: f.name, mime: f.type, contenido_base64: await aBase64(f) });
        hechos++;
      } catch (e) { fallas.push(`${f.name}: ${e.message || e}`); }
    }
    setSubiendo((p) => ({ ...p, [id]: fallas.length ? `⚠ ${hechos} subido(s); no se pudo: ${fallas.join("; ")}` : `✓ ${hechos} archivo(s) subido(s)` }));
    setTimeout(() => setSubiendo((p) => { const n = { ...p }; if (!String(n[id] || "").startsWith("⚠")) delete n[id]; return n; }), 6000);
    cargar(id);
  };
  const elegirArchivos = (id) => { destinoRef.current = id; if (inputRef.current) { inputRef.current.value = ""; inputRef.current.click(); } };
  const zonaSoltar = (id) => ({
    onDragOver: (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); e.stopPropagation(); if (arrastre !== id) setArrastre(id); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setArrastre((a) => (a === id ? null : a)); },
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setArrastre(null); subirA(id, e.dataTransfer.files); },
  });

  /* Buscador (Drive encuentra palabras que empiezan con el texto: "telmex", "00271", "101226"). */
  const [texto, setTexto] = useState("");
  const [busq, setBusq] = useState(null);          // { cargando, resultados, error, texto }
  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2) { setBusq(null); return; }
    let vivo = true;
    setBusq((b) => ({ ...(b || {}), cargando: true, error: "", texto: t }));
    const h = setTimeout(async () => {
      try {
        const r = await invocarDrive({ accion: "buscar", unidad, texto: t });
        if (vivo) setBusq({ cargando: false, resultados: r.resultados || [], error: "", texto: t });
      } catch (e) { if (vivo) setBusq({ cargando: false, resultados: [], error: e.message || String(e), texto: t }); }
    }, 450);
    return () => { vivo = false; clearTimeout(h); };
  }, [texto, unidad]);
  const abrirResultado = (x) => {
    setTexto(""); setBusq(null);
    if (x.carpeta) irA([...x.ruta, { id: x.id, nombre: x.nombre }]);
    else irA(x.ruta, x.id);
  };

  /* Ícono según el tipo de carpeta (por su nombre). */
  const icono = (it) => {
    if (!it.carpeta) return null;
    const n = it.nombre || "";
    if (/^\d{4}$/.test(n)) return "🗂️";
    if (/^\d{1,2}\s*-\s*[A-Za-zÁÉÍÓÚáéíóú]{3}/.test(n)) return "🗓️";
    if (/\d{6}/.test(n) && !/^\d{1,5}\s*-?\s*[A-Za-z]/.test(n)) return "📅";
    if (/^\d{1,5}\s*-?\s*\S/.test(n) || /REVISANDO/i.test(n)) return "🏢";
    if (/^(QRO|zona|regi[oó]n|norte|sur|centro|golfo|sureste)/i.test(n)) return "📍";
    return "📁";
  };
  const etiqueta = (it) => it.ligada && (
    <span title={it.ligada.concepto} style={{ fontSize: 11, padding: "1px 8px", borderRadius: 10, background: `${T.accent}22`, color: T.accent, fontWeight: 600, whiteSpace: "nowrap" }}>
      {it.ligada.folio || "ligada"}
    </span>
  );
  const avisoSubida = (id, sangria = 0) => subiendo[id] && (
    <div style={{ fontSize: 12, padding: `3px 0 3px ${sangria}px`, color: String(subiendo[id]).startsWith("⚠") ? T.amberDim : T.textDim }}>
      {subiendo[id]}
      {String(subiendo[id]).startsWith("⚠") && (
        <button type="button" onClick={() => setSubiendo((p) => { const n = { ...p }; delete n[id]; return n; })}
          style={{ marginLeft: 8, border: "none", background: "transparent", color: T.textFaint, cursor: "pointer" }}>✕</button>
      )}
    </div>
  );

  /* ---------- Panel izquierdo: solo carpetas ---------- */
  const alternar = (id) => setAbiertas((prev) => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else { n.add(id); if (!nodos[id]?.items) cargar(id); }
    return n;
  });
  const ramaIzq = (it, camino) => {
    const miRuta = [...camino, { id: it.id, nombre: it.nombre }];
    const abierta = abiertas.has(it.id);
    const hijo = nodos[it.id];
    const sel = actual === it.id;
    const subcarpetas = (hijo?.items || []).filter((h) => h.carpeta);
    return (
      <div key={it.id}>
        <div {...zonaSoltar(it.id)}
          onClick={() => irA(miRuta)}
          style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 32, padding: "0 6px", borderRadius: 6, cursor: "pointer",
                   fontSize: 13.5, background: arrastre === it.id ? `${T.accent}18` : sel ? `${T.accent}1f` : "transparent",
                   outline: arrastre === it.id ? `2px dashed ${T.accent}` : "none", color: sel ? T.accent : T.text, fontWeight: sel ? 600 : 400 }}
          onMouseEnter={(e) => { if (!sel && arrastre !== it.id) e.currentTarget.style.background = T.panelAlt; }}
          onMouseLeave={(e) => { if (!sel && arrastre !== it.id) e.currentTarget.style.background = "transparent"; }}>
          <span onClick={(e) => { e.stopPropagation(); alternar(it.id); }}
            style={{ width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", color: T.textFaint, fontSize: 11, flexShrink: 0, borderRadius: 4 }}>
            {abierta ? "▼" : "▶"}
          </span>
          <span style={{ flexShrink: 0 }}>{icono(it)}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.nombre}</span>
          {it.ligada && <span title={`Ligada: ${it.ligada.folio || ""}`} style={{ width: 7, height: 7, borderRadius: 4, background: T.accent, flexShrink: 0 }} />}
        </div>
        {abierta && (
          <div style={{ marginLeft: 16, paddingLeft: 6, borderLeft: `1px solid ${T.border}` }}>
            {hijo?.cargando && !hijo?.items && <div style={{ fontSize: 12, color: T.textFaint, padding: "4px 8px" }}>Cargando…</div>}
            {hijo?.error && <div style={{ fontSize: 12, color: T.red, padding: "4px 8px" }}>{hijo.error}</div>}
            {hijo?.items && !subcarpetas.length && <div style={{ fontSize: 12, color: T.textFaint, fontStyle: "italic", padding: "4px 8px" }}>Sin subcarpetas</div>}
            {subcarpetas.map((h) => ramaIzq(h, miRuta))}
          </div>
        )}
      </div>
    );
  };

  /* ---------- Panel derecho: contenido de la carpeta actual ---------- */
  const contenido = nodos[actual];
  const nombreActual = ruta.length ? ruta[ruta.length - 1].nombre : `Programaciones de Pago ${unidad}`;
  const urlActual = idReal(actual) ? `https://drive.google.com/drive/folders/${idReal(actual)}` : null;
  const filaDer = (it) => {
    const destacado = marcado === it.id;
    return (
      <div key={it.id} {...(it.carpeta ? zonaSoltar(it.id) : {})}
        onClick={() => { if (it.carpeta) irA([...ruta, { id: it.id, nombre: it.nombre }]); else if (it.url) window.open(it.url, "_blank", "noopener"); }}
        style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "6px 10px", borderRadius: 8, cursor: "pointer",
                 borderBottom: `1px solid ${T.borderSoft}`,
                 background: arrastre === it.id ? `${T.accent}18` : destacado ? `${T.amber}22` : "transparent",
                 outline: arrastre === it.id ? `2px dashed ${T.accent}` : "none" }}
        onMouseEnter={(e) => { if (arrastre !== it.id && !destacado) e.currentTarget.style.background = T.panelAlt; }}
        onMouseLeave={(e) => { if (arrastre !== it.id && !destacado) e.currentTarget.style.background = "transparent"; }}>
        <span style={{ fontSize: 20, width: 26, textAlign: "center", flexShrink: 0 }}>
          {it.carpeta ? icono(it) : it.icono ? <img src={it.icono} alt="" width={20} height={20} /> : "📄"}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: it.carpeta ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.nombre}</div>
          <div style={{ fontSize: 12, color: T.textFaint, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span>{it.carpeta ? "Carpeta" : fmtTam(it.tamano)}</span>
            {it.modificado && <span>· {fmtMod(it.modificado)}</span>}
            {etiqueta(it)}
            {it.ligada?.concepto && <span style={{ color: T.textDim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>{it.ligada.concepto}</span>}
          </div>
          {avisoSubida(it.id)}
        </div>
        {it.carpeta && !it.ligada && (
          <Button variant="ghost" title="Ligar esta carpeta a una transacción"
            onClick={(e) => { e.stopPropagation(); setLigarCarpeta({ carpeta: { id: it.id, nombre: it.nombre }, ruta, recargar: actual }); }}>🔗 Ligar</Button>
        )}
        {it.carpeta && (
          <Button variant="ghost" title="Subir archivos a esta carpeta" onClick={(e) => { e.stopPropagation(); elegirArchivos(it.id); }}>⬆ Subir</Button>
        )}
        {it.url && (
          <a href={it.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Abrir en Drive"
            style={{ color: T.accent, textDecoration: "none", fontSize: 15, padding: "0 6px" }}>↗</a>
        )}
      </div>
    );
  };

  const padreActual = ruta.length > 1 ? ruta[ruta.length - 2].id : "raiz";
  const ligadaActual = ruta.length ? (nodos[padreActual]?.items || []).find((x) => x.id === actual)?.ligada : null;
  const r = nodos.raiz;
  const carpetasRaiz = (r?.items || []).filter((x) => x.carpeta);
  const items = contenido?.items || [];
  const ordenados = [...items.filter((x) => x.carpeta), ...items.filter((x) => !x.carpeta)];

  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 260 }}>
          <TextInput value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar carpeta o archivo: telmex, 00271, 101226…" style={{ width: "100%", fontSize: 14, padding: "8px 10px" }} />
          {texto && (
            <button type="button" onClick={() => { setTexto(""); setBusq(null); }} title="Limpiar búsqueda"
              style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "transparent", color: T.textFaint, cursor: "pointer", fontSize: 14 }}>✕</button>
          )}
        </div>
        {abiertas.size > 0 && <Button variant="ghost" onClick={() => setAbiertas(new Set())}>Contraer todo</Button>}
        <Button variant="ghost" onClick={() => setRecarga((n) => n + 1)} disabled={r?.cargando}>{r?.cargando ? "Cargando…" : "Actualizar"}</Button>
      </div>

      {r?.error && <div style={{ color: T.red, fontSize: 12.5, marginBottom: 8 }}>{r.error}</div>}
      {r?.cargando && !r?.items && <div style={{ fontSize: 13, color: T.textFaint, padding: 8 }}>Leyendo Drive…</div>}

      {r?.items && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 300px) minmax(0, 1fr)", border: `1px solid ${T.border}`, borderRadius: 10, overflow: "hidden", background: T.panel }}>
          {/* Izquierda */}
          <div style={{ borderRight: `1px solid ${T.border}`, padding: 6, maxHeight: "68vh", overflowY: "auto" }}>
            <div {...zonaSoltar("raiz")} onClick={() => irA([])}
              style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 32, padding: "0 8px", borderRadius: 6, cursor: "pointer", fontSize: 13.5,
                       fontWeight: 600, background: actual === "raiz" ? `${T.accent}1f` : "transparent", color: actual === "raiz" ? T.accent : T.text }}>
              📁 <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Programaciones {unidad}</span>
            </div>
            {carpetasRaiz.map((it) => ramaIzq(it, []))}
          </div>

          {/* Derecha */}
          <div {...zonaSoltar(actual)} style={{ display: "flex", flexDirection: "column", minWidth: 0, maxHeight: "68vh",
                  outline: arrastre === actual ? `2px dashed ${T.accent}` : "none", outlineOffset: -4 }}>
            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: T.textDim, display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
                {busq ? <span>Resultados para <b style={{ color: T.text }}>“{busq.texto}”</b></span> : <>
                  <a onClick={() => irA([])} style={{ cursor: "pointer", color: ruta.length ? T.accent : T.text, fontWeight: ruta.length ? 400 : 600 }}>Programaciones {unidad}</a>
                  {ruta.map((x, i) => (
                    <span key={x.id} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                      <span style={{ color: T.textFaint }}>›</span>
                      {i === ruta.length - 1
                        ? <b style={{ color: T.text }}>{x.nombre}</b>
                        : <a onClick={() => irA(ruta.slice(0, i + 1))} style={{ cursor: "pointer", color: T.accent }}>{x.nombre}</a>}
                    </span>
                  ))}
                </>}
              </div>
              {!busq && <>
                {ruta.length > 0 && !ligadaActual && (
                  <Button variant="ghost" title="Ligar la carpeta abierta a una transacción"
                    onClick={() => setLigarCarpeta({ carpeta: ruta[ruta.length - 1], ruta: ruta.slice(0, -1), recargar: ruta.length > 1 ? ruta[ruta.length - 2].id : "raiz" })}>🔗 Ligar esta carpeta</Button>
                )}
                {ligadaActual && (
                  <span title={ligadaActual.concepto} style={{ fontSize: 12, padding: "2px 9px", borderRadius: 10, background: `${T.accent}22`, color: T.accent, fontWeight: 600 }}>
                    Ligada: {ligadaActual.folio || "transacción"}
                  </span>
                )}
                <Button variant="ghost" onClick={() => elegirArchivos(actual)}>⬆ Subir aquí</Button>
                {urlActual && <a href={urlActual} target="_blank" rel="noreferrer" style={{ color: T.accent, fontSize: 13 }}>Abrir en Drive ↗</a>}
              </>}
            </div>

            <div style={{ overflowY: "auto", padding: 6, flex: 1 }}>
              {busq ? (
                busq.cargando ? <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>Buscando…</div>
                : busq.error ? <div style={{ fontSize: 13, color: T.red, padding: 10 }}>{busq.error}</div>
                : !busq.resultados.length ? <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>Nada encontrado dentro de Programaciones {unidad}. Drive busca palabras que empiezan con el texto.</div>
                : busq.resultados.map((x) => (
                  <div key={x.id} onClick={() => abrirResultado(x)}
                    style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "6px 10px", borderRadius: 8, cursor: "pointer", borderBottom: `1px solid ${T.borderSoft}` }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = T.panelAlt; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                    <span style={{ fontSize: 20, width: 26, textAlign: "center" }}>{x.carpeta ? icono(x) : x.icono ? <img src={x.icono} alt="" width={20} height={20} /> : "📄"}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: x.carpeta ? 600 : 400 }}>{x.nombre}</div>
                      <div style={{ fontSize: 12, color: T.textFaint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {x.ruta.length ? x.ruta.map((p) => p.nombre).join(" › ") : `Programaciones ${unidad}`}
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: T.accent }}>Ir →</span>
                  </div>
                ))
              ) : (
                <>
                  {avisoSubida(actual, 10)}
                  {contenido?.cargando && !contenido?.items && <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>Cargando…</div>}
                  {contenido?.error && <div style={{ fontSize: 13, color: T.red, padding: 10 }}>{contenido.error}</div>}
                  {contenido?.items && !items.length && <div style={{ fontSize: 13, color: T.textFaint, fontStyle: "italic", padding: 10 }}>Esta carpeta está vacía.</div>}
                  {ordenados.map(filaDer)}
                  <div onClick={() => elegirArchivos(actual)}
                    style={{ margin: "10px 4px 4px", border: `1.5px dashed ${arrastre === actual ? T.accent : T.border}`, borderRadius: 8, padding: 14,
                             textAlign: "center", fontSize: 13, color: arrastre === actual ? T.accent : T.textFaint, cursor: "pointer" }}>
                    ⬆ Arrastra archivos aquí (o da clic) para subirlos a <b>{nombreActual}</b> · máx. {MAX_MB} MB c/u
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      <input ref={inputRef} type="file" multiple style={{ display: "none" }}
        onChange={(e) => subirA(destinoRef.current, e.target.files)} />
      {ligarCarpeta && (
        <LigarCarpetaModal unidad={unidad} carpeta={ligarCarpeta.carpeta} ruta={ligarCarpeta.ruta}
          transacciones={transacciones} proveedores={proveedores}
          alCerrar={() => setLigarCarpeta(null)}
          alLigar={() => { const k = ligarCarpeta.recargar; setLigarCarpeta(null); cargar(k); if (k !== actual) cargar(actual); }} />
      )}
      <div style={{ fontSize: 11.5, color: T.textFaint, marginTop: 6 }}>
        Clic en una carpeta para ver su contenido; la flecha solo abre o cierra la rama. El punto azul y las etiquetas azules marcan carpetas ligadas a una transacción.
      </div>
    </div>
  );
}

export function EscaneoDrivePanel({ unidad, transacciones = [], proveedores = [], gruposZona = {} }) {
  const [habilitada, setHabilitada] = useState(null);
  const [avance, setAvance] = useState("");
  const [filas, setFilas] = useState(null);
  const [elegidas, setElegidas] = useState({});   // carpeta_id -> transaccion_id
  const [copiar, setCopiar] = useState(false);
  const [ligando, setLigando] = useState(null);
  const [error, setError] = useState("");
  const [filtro, setFiltro] = useState("propuestas");
  const [buscar, setBuscar] = useState("");
  const [mes, setMes] = useState("");
  const [vista, setVista] = useState("arbol");
  /* v3.64.0: en "Escanear y ligar" el árbol queda en un recuadro debajo (misma instancia: no se vuelve a construir). */
  const [arbolAbajo, setArbolAbajo] = useState(true);
  /* v3.62.0: carpetas que no se quieren volver a ver en el escaneo (se
     recuerdan en este navegador, por compañía). */
  const claveOcultas = `drive-escaneo-ocultas-${unidad}`;
  const [ocultas, setOcultas] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(claveOcultas) || "[]")); } catch { return new Set(); } });
  const guardarOcultas = (set) => { setOcultas(set); try { localStorage.setItem(claveOcultas, JSON.stringify([...set])); } catch { /* */ } };

  useEffect(() => {
    companiasConDrive().then((st) => setHabilitada(st.has(unidad)));
    setFilas(null);
    try { setOcultas(new Set(JSON.parse(localStorage.getItem(`drive-escaneo-ocultas-${unidad}`) || "[]"))); } catch { setOcultas(new Set()); }
  }, [unidad]);

  const escanear = async () => {
    setError(""); setFilas(null); setLigando(null);
    try {
      setAvance("Leyendo los meses…");
      const { meses, raiz, en_raiz } = await invocarDrive({ accion: "meses", unidad });
      if (!meses.length) {
        throw new Error(`En "${raiz || "la raíz"}" no encontré carpetas de mes con el formato MM-MES (p. ej. 12-DIC)` +
          (en_raiz?.length ? `. Lo que hay ahí: ${en_raiz.join(", ")}.` : ": la carpeta se ve vacía para la cuenta conectada (¿está compartida con ella?)."));
      }
      const entradas = []; let ligadas = [];
      for (const [i, m] of meses.entries()) {
        setAvance(`Escaneando ${m.nombre}${m.anio !== 2026 ? " " + m.anio : ""} (${i + 1} de ${meses.length})…`);
        const r = await invocarDrive({ accion: "escanear_mes", unidad, mes_id: m.id });
        entradas.push(...r.entradas); ligadas = r.ligadas;
      }
      const res = cruzar({ entradas, ligadas, transacciones: transacciones.filter((t) => t.unidad_detectada === unidad), proveedores: proveedores.filter((p) => p.unidad === unidad), gruposZona });
      setFilas(res);
      // Propuestas iniciales sin repetir transacción: si dos carpetas proponen la
      // misma, se queda la de mejor coincidencia de concepto.
      const mejor = new Map();
      res.forEach((f) => {
        if (!f.propuesta) return;
        const sc = f.opciones.find((o) => o.t.id === f.propuesta)?.score || 0;
        const prev = mejor.get(f.propuesta);
        if (!prev || sc > prev.sc) mejor.set(f.propuesta, { clave: f.clave, sc });
      });
      setElegidas(Object.fromEntries([...mejor.entries()].map(([tx, v]) => [v.clave, tx])));
    } catch (e) { setError(e.message || String(e)); }
    setAvance("");
  };

  /* ---------- Diagnóstico de cada fila ---------- */
  const usos = new Map();
  Object.entries(elegidas).forEach(([c, tx]) => { if (tx) usos.set(tx, [...(usos.get(tx) || []), c]); });
  const PROBLEMAS = {
    repetida: { label: "Transacción repetida", tono: "red", ayuda: "La misma transacción está elegida para otra carpeta." },
    sin_candidata: { label: "Sin transacción", tono: "amber", ayuda: "No hay transacción de ese día, región y proveedor sin carpeta." },
    varias: { label: "Varias opciones", tono: "amber", ayuda: "Hay más de una transacción posible y ninguna destaca por concepto." },
    baja: { label: "Coincidencia débil", tono: "amber", ayuda: "La transacción elegida no se parece al nombre de la carpeta." },
    sin_sae: { label: "Proveedor sin número", tono: "amber", ayuda: "El nombre de la carpeta del proveedor no trae número SAE." },
    sin_fecha: { label: "Día sin fecha", tono: "amber", ayuda: "El nombre de la carpeta del día no trae DDMMAA." },
    revisando: { label: "En revisión", tono: "gris", ayuda: "La carpeta del proveedor dice REVISANDO." },
  };
  const problemasDe = (f) => {
    const out = [];
    const tx = elegidas[f.clave];
    if (tx && (usos.get(tx) || []).length > 1) out.push("repetida");
    if (!f.opciones.length) out.push("sin_candidata");
    else if (!tx && f.opciones.length > 1) out.push("varias");
    if (tx && f.carpeta.nivel === "transacción") {
      const sc = f.opciones.find((o) => o.t.id === tx)?.score || 0;
      if (sc < 0.3) out.push("baja");
    }
    if (f.sinSae) out.push("sin_sae");
    if (f.sinFecha) out.push("sin_fecha");
    if (f.revisando) out.push("revisando");
    return out;
  };

  /* ---------- Acciones de depuración ---------- */
  const resolverRepetidas = () => {
    const nuevo = { ...elegidas };
    usos.forEach((claves, tx) => {
      if (claves.length < 2) return;
      const conScore = claves.map((c) => ({ c, sc: (filas.find((f) => f.clave === c)?.opciones.find((o) => o.t.id === tx)?.score) || 0 }))
        .sort((a, b) => b.sc - a.sc);
      conScore.slice(1).forEach(({ c }) => { delete nuevo[c]; });
    });
    setElegidas(nuevo); setError("");
  };
  const quitarDebiles = () => {
    const nuevo = { ...elegidas };
    (filas || []).forEach((f) => { if (problemasDe(f).includes("baja")) delete nuevo[f.clave]; });
    setElegidas(nuevo);
  };
  const limpiarVisibles = () => {
    const nuevo = { ...elegidas };
    visibles.forEach((f) => { delete nuevo[f.clave]; });
    setElegidas(nuevo);
  };
  const proponerVisibles = () => {
    const nuevo = { ...elegidas };
    visibles.forEach((f) => { if (f.propuesta && !nuevo[f.clave]) nuevo[f.clave] = f.propuesta; });
    setElegidas(nuevo);
  };
  const ocultar = (clave) => {
    const n = new Set(ocultas); n.add(clave); guardarOcultas(n);
    setElegidas((p) => { const x = { ...p }; delete x[clave]; return x; });
  };
  const mostrar = (clave) => { const n = new Set(ocultas); n.delete(clave); guardarOcultas(n); };

  const ligarElegidas = async () => {
    const lista = Object.entries(elegidas).filter(([c, tx]) => tx && !ocultas.has(c));
    const nRep = [...usos.values()].filter((c) => c.length > 1).length;
    if (nRep) { setError(`Hay ${nRep} transacción(es) elegida(s) para más de una carpeta. Usa "Resolver repetidas" o corrígelas en el filtro Con problemas.`); return; }
    setError("");
    const res = { total: lista.length, hechas: 0, ok: 0, fallas: [] };
    setLigando({ ...res });
    for (const [carpetaId, txId] of lista) {
      try { await invocarDrive({ accion: "ligar", transaccion_id: txId, carpeta: carpetaId, copiar }); res.ok++; }
      catch (e) { res.fallas.push({ carpetaId, error: e.message || String(e) }); }
      res.hechas++; setLigando({ ...res });
    }
    const ok = new Set(lista.map(([c]) => c).filter((c) => !res.fallas.some((f) => f.carpetaId === c)));
    setFilas((prev) => prev.filter((f) => !ok.has(f.clave)));
    setElegidas((prev) => Object.fromEntries(Object.entries(prev).filter(([c]) => !ok.has(c))));
  };

  if (habilitada === false) {
    return <div style={{ fontSize: 12.5, color: T.textFaint, padding: 16 }}>{unidad} todavía no tiene configurada su carpeta de Programaciones de Pago en Drive.</div>;
  }

  /* ---------- Filtros ---------- */
  const q = normTxt(buscar);
  const coincideTexto = (f) => !q || normTxt(f.ruta).includes(q) || f.opciones.some(({ t }) =>
    normTxt(`${t.folio_transaccion} ${t.concepto_detallado} ${t.proveedor}`).includes(q));
  const base = (filas || []).filter((f) => (filtro === "ocultas" ? ocultas.has(f.clave) : !ocultas.has(f.clave)) && (!mes || f.mes === mes) && coincideTexto(f));
  const conProblemas = (f) => problemasDe(f).some((k) => k !== "revisando");
  const FILTROS = [
    ["propuestas", "Con propuesta", (f) => !!elegidas[f.clave]],
    ["sin", "Sin propuesta", (f) => !elegidas[f.clave]],
    ["problemas", "Con problemas", conProblemas],
    ...Object.keys(PROBLEMAS).map((k) => [`p:${k}`, PROBLEMAS[k].label, (f) => problemasDe(f).includes(k)]),
    ["todas", "Todas", () => true],
    ["ocultas", "Ocultas", () => true],
  ];
  const fnFiltro = (FILTROS.find(([k]) => k === filtro) || FILTROS[0])[2];
  const visibles = base.filter(fnFiltro);
  const nElegidas = Object.entries(elegidas).filter(([c, tx]) => tx && !ocultas.has(c)).length;
  const nRepetidas = [...usos.values()].filter((c) => c.length > 1).length;
  const nDebiles = (filas || []).filter((f) => problemasDe(f).includes("baja")).length;
  const meses = [...new Set((filas || []).map((f) => f.mes).filter(Boolean))].sort();
  const contar = (fn) => (filas || []).filter((f) => !ocultas.has(f.clave) && (!mes || f.mes === mes) && coincideTexto(f)).filter(fn).length;
  const ocupado = !!avance || !!(ligando && ligando.hechas < ligando.total);

  const th = { textAlign: "left", padding: "6px 8px", fontSize: 10.5, color: T.textFaint, textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", borderBottom: `1px solid ${T.borderSoft}`, fontSize: 12, verticalAlign: "top" };
  const colorTono = { red: T.red, amber: T.amberDim || T.amber, gris: T.textFaint };
  const chip = (k) => (
    <span key={k} title={PROBLEMAS[k].ayuda}
      style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 10, border: `1px solid ${colorTono[PROBLEMAS[k].tono]}`, color: colorTono[PROBLEMAS[k].tono], whiteSpace: "nowrap" }}>
      {PROBLEMAS[k].label}
    </span>
  );

  return (
    <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 700, flex: 1 }}>Carpetas en Drive</div>
        <Button variant={vista === "arbol" ? "primary" : "ghost"} onClick={() => setVista("arbol")}>Árbol</Button>
        <Button variant={vista === "ligar" ? "primary" : "ghost"} onClick={() => setVista("ligar")}>Escanear y ligar</Button>
      </div>
      {vista === "ligar" && <>
      <div style={{ fontSize: 12, color: T.textDim, margin: "4px 0 12px", lineHeight: 1.5 }}>
        Recorre "Programaciones de Pago {unidad}" y propone a qué transacción corresponde cada carpeta que ya existe
        (por día, región, proveedor y concepto). Revisa y liga las que estén bien; nada se liga solo.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <Button onClick={escanear} disabled={ocupado}>{avance ? "Escaneando…" : filas ? "Volver a escanear" : "Escanear Drive"}</Button>
        {avance && <span style={{ fontSize: 12, color: T.textDim }}>{avance}</span>}
        {filas && (
          <>
            <TextInput value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar carpeta, folio, concepto…" style={{ width: 240 }} />
            <select value={mes} onChange={(e) => setMes(e.target.value)}
              style={{ padding: "6px 8px", borderRadius: 6, border: `1px solid ${T.border}`, background: T.panel, color: T.text, fontSize: 12 }}>
              <option value="">Todos los meses</option>
              {meses.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <div style={{ flex: 1 }} />
            <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
              Copiar también los archivos de la app
            </label>
            <Button onClick={ligarElegidas} disabled={!nElegidas || ocupado}>Ligar seleccionadas ({nElegidas})</Button>
          </>
        )}
      </div>

      {filas && (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {FILTROS.map(([k, l, fn]) => {
              const n = k === "ocultas" ? (filas || []).filter((f) => ocultas.has(f.clave)).length : contar(fn);
              if (k.startsWith("p:") && !n) return null;
              return (
                <Button key={k} variant={filtro === k ? "primary" : "ghost"} onClick={() => setFiltro(k)}
                  style={k.startsWith("p:") ? { fontSize: 11.5, padding: "4px 9px" } : undefined}>
                  {l} ({n})
                </Button>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10, padding: "8px 10px",
                        background: T.panelAlt, border: `1px solid ${T.borderSoft}`, borderRadius: 8, fontSize: 12 }}>
            <b style={{ color: T.textDim }}>Depurar:</b>
            <Button variant="ghost" disabled={!nRepetidas} onClick={resolverRepetidas}
              title="Deja cada transacción solo en la carpeta que mejor coincide por concepto">Resolver repetidas ({nRepetidas})</Button>
            <Button variant="ghost" disabled={!nDebiles} onClick={quitarDebiles}
              title="Quita la selección de las carpetas cuyo nombre no se parece al concepto">Quitar coincidencias débiles ({nDebiles})</Button>
            <Button variant="ghost" disabled={!visibles.length} onClick={proponerVisibles}>Usar propuestas en la vista</Button>
            <Button variant="ghost" disabled={!visibles.length} onClick={limpiarVisibles}>Quitar selección de la vista</Button>
            <span style={{ color: T.textFaint }}>· {visibles.length} carpeta(s) en la vista</span>
          </div>
        </>
      )}

      {error && <div style={{ color: T.red, fontSize: 12, marginBottom: 10 }}>{error}</div>}
      {ligando && (
        <div style={{ fontSize: 12, color: ligando.fallas.length ? T.amberDim : T.textDim, marginBottom: 10 }}>
          {ligando.hechas < ligando.total ? `Ligando ${ligando.hechas} de ${ligando.total}…` : `${ligando.ok} de ${ligando.total} ligadas.`}
          {ligando.fallas.map((f) => <div key={f.carpetaId}>· {f.error}</div>)}
        </div>
      )}
      {filas && !visibles.length && <div style={{ fontSize: 12, color: T.textFaint, padding: "10px 0" }}>No hay carpetas en esta vista.</div>}
      {filas && visibles.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Carpeta en Drive</th><th style={th}>Transacción</th><th style={{ ...th, width: 70 }} /></tr></thead>
            <tbody>
              {visibles.map((f) => {
                const probs = problemasDe(f);
                const rep = probs.includes("repetida");
                return (
                  <tr key={f.clave} style={{ background: rep ? `${T.red}10` : "transparent" }}>
                    <td style={{ ...td, width: "45%" }}>
                      <a href={f.carpeta.url} target="_blank" rel="noreferrer" style={{ color: T.accent }}>📁 {f.ruta}</a>
                      {f.carpeta.nivel === "proveedor" && f.archivos > 0 && (
                        <div style={{ fontSize: 10.5, color: T.textFaint }}>{f.archivos} archivo(s) directo en la carpeta del proveedor</div>
                      )}
                      {f.auxOmitidas > 0 && (
                        <div style={{ fontSize: 10.5, color: T.textFaint }}>{f.auxOmitidas} subcarpeta(s) de apoyo omitida(s) (Imágenes, XML…)</div>
                      )}
                      {probs.length > 0 && <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>{probs.map(chip)}</div>}
                    </td>
                    <td style={td}>
                      {!f.opciones.length ? (
                        <span style={{ color: T.textFaint }}>No hay transacción de ese día, región y proveedor sin carpeta.</span>
                      ) : (
                        <select value={elegidas[f.clave] || ""} onChange={(e) => setElegidas((p) => ({ ...p, [f.clave]: e.target.value }))}
                          style={{ width: "100%", padding: "5px 6px", borderRadius: 6, border: `1px solid ${rep ? T.red : T.border}`, background: T.panel, color: T.text, fontSize: 12 }}>
                          <option value="">— No ligar —</option>
                          {f.opciones.map(({ t, score }) => {
                            const otra = (usos.get(t.id) || []).some((c) => c !== f.clave);
                            return (
                              <option key={t.id} value={t.id}>
                                {t.folio_transaccion || "(sin folio)"} · {t.concepto_detallado || "sin concepto"} · {fmtMonto(t)}{score >= 0.5 ? " ✓" : ""}{otra ? "  (ya elegida en otra carpeta)" : ""}
                              </option>
                            );
                          })}
                        </select>
                      )}
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>
                      {ocultas.has(f.clave)
                        ? <Button variant="ghost" onClick={() => mostrar(f.clave)} title="Volver a mostrar en el escaneo">Mostrar</Button>
                        : <Button variant="ghost" onClick={() => ocultar(f.clave)} title="No volver a mostrar esta carpeta en el escaneo">Ocultar</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </>}
      <div style={vista === "ligar"
        ? { marginTop: 16, border: `1px solid ${T.border}`, borderRadius: 8, padding: "10px 12px", background: T.panelAlt || T.panel }
        : { marginTop: 12 }}>
        {vista === "ligar" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: arbolAbajo ? 8 : 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>Árbol de Drive</div>
            <Button variant="ghost" onClick={() => setArbolAbajo((v) => !v)}>{arbolAbajo ? "Ocultar árbol" : "Mostrar árbol"}</Button>
          </div>
        )}
        <div style={{ display: vista === "ligar" && !arbolAbajo ? "none" : "block" }}>
          <ArbolDrive unidad={unidad} transacciones={transacciones} proveedores={proveedores} />
        </div>
      </div>
    </div>
  );
}
