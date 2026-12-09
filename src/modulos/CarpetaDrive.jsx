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
    const r = await invocarDrive({ accion: "ligar", transaccion_id: t.id, carpeta: valor });
    setLigando(false); setLiga(""); return r;
  });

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
        {!carpeta && (
          <Button type="button" variant="ghost" disabled={!!trabajando} onClick={() => (ligando ? setLigando(false) : verCandidatas())}>
            {ligando ? "Cancelar" : "Ligar carpeta existente"}
          </Button>
        )}
      </div>
      {aviso && <div style={{ fontSize: 11.5, color: colorAviso, marginTop: 6, lineHeight: 1.5 }}>{aviso.texto}</div>}
      {ligando && !carpeta && (
        <div style={{ marginTop: 10, borderTop: `1px solid ${T.borderSoft}`, paddingTop: 10 }}>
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
              {c.ligada_a
                ? <span style={{ fontSize: 11, color: T.textFaint }}>ya ligada a otra transacción</span>
                : <Button type="button" variant="ghost" disabled={!!trabajando} onClick={() => ligar(c.id)}>Ligar esta</Button>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
            <TextInput value={liga} onChange={(e) => setLiga(e.target.value)} placeholder="…o pega aquí la liga de la carpeta de Drive" style={{ flex: 1 }} />
            <Button type="button" disabled={!liga.trim() || !!trabajando} onClick={() => ligar(liga.trim())}>Ligar</Button>
          </div>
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
    const hojas = e.subcarpetas.length
      ? e.subcarpetas.map((s) => ({ ...s, nivel: "transacción" }))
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
        fecha, region: e.region, archivos: e.archivos, opciones, propuesta,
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

function ArbolDrive({ unidad }) {
  const [nodos, setNodos] = useState({});          // carpeta_id -> { cargando, items, error }
  const [abiertas, setAbiertas] = useState(() => new Set());
  const [raiz, setRaiz] = useState(null);
  const [recarga, setRecarga] = useState(0);

  const cargar = async (id) => {
    setNodos((p) => ({ ...p, [id || "raiz"]: { ...(p[id || "raiz"] || {}), cargando: true, error: "" } }));
    try {
      const r = await invocarDrive({ accion: "listar", unidad, carpeta: id || "" });
      if (!id) setRaiz(r.carpeta_id);
      setNodos((p) => ({ ...p, [id || "raiz"]: { cargando: false, items: r.items, error: "" } }));
    } catch (e) {
      setNodos((p) => ({ ...p, [id || "raiz"]: { cargando: false, items: p[id || "raiz"]?.items || null, error: e.message || String(e) } }));
    }
  };
  useEffect(() => { setNodos({}); setAbiertas(new Set()); setRaiz(null); cargar(null); }, [unidad, recarga]);

  /* v3.56.0: subir archivos a una carpeta (botón ⬆ o arrastrando sobre la carpeta). */
  const [subiendo, setSubiendo] = useState({});      // carpeta_id -> texto de avance / error
  const [arrastre, setArrastre] = useState(null);    // carpeta_id con archivos encima
  const inputRef = useRef(null);
  const destinoRef = useRef(null);
  const MAX_MB = 20;
  const aBase64 = (f) => new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => mal(new Error(`No se pudo leer ${f.name}`));
    r.readAsDataURL(f);
  });
  const subirA = async (id, archivos) => {
    const lista = [...(archivos || [])];
    if (!id || !lista.length) return;
    const grandes = lista.filter((f) => f.size > MAX_MB * 1048576);
    const buenos = lista.filter((f) => f.size <= MAX_MB * 1048576);
    const fallas = grandes.map((f) => `${f.name}: pesa más de ${MAX_MB} MB`);
    let hechos = 0;
    for (const f of buenos) {
      setSubiendo((p) => ({ ...p, [id]: `Subiendo ${hechos + 1} de ${buenos.length}: ${f.name}…` }));
      try {
        await invocarDrive({ accion: "subir", unidad, carpeta: id, nombre: f.name, mime: f.type, contenido_base64: await aBase64(f) });
        hechos++;
      } catch (e) { fallas.push(`${f.name}: ${e.message || e}`); }
    }
    setSubiendo((p) => ({ ...p, [id]: fallas.length
      ? `⚠ ${hechos} subido(s); no se pudo: ${fallas.join("; ")}`
      : `✓ ${hechos} archivo(s) subido(s)` }));
    setTimeout(() => setSubiendo((p) => { const n = { ...p }; if (!String(n[id] || "").startsWith("⚠")) delete n[id]; return n; }), 6000);
    setAbiertas((prev) => new Set(prev).add(id));
    cargar(id);
  };
  const elegirArchivos = (id) => { destinoRef.current = id; if (inputRef.current) { inputRef.current.value = ""; inputRef.current.click(); } };

  const alternar = (id) => {
    setAbiertas((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else { n.add(id); if (!nodos[id]?.items) cargar(id); }
      return n;
    });
  };

  const fila = (it, nivel) => {
    const abierta = abiertas.has(it.id);
    const hijo = nodos[it.id];
    const encima = arrastre === it.id;
    const soltar = it.carpeta ? {
      onDragOver: (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); e.stopPropagation(); if (arrastre !== it.id) setArrastre(it.id); } },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setArrastre((a) => (a === it.id ? null : a)); },
      onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setArrastre(null); subirA(it.id, e.dataTransfer.files); },
    } : {};
    return (
      <div key={it.id}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 6px", paddingLeft: 6 + nivel * 18,
                      borderRadius: 5, fontSize: 12.5, cursor: it.carpeta ? "pointer" : "default",
                      outline: encima ? `2px dashed ${T.accent}` : "none", background: encima ? `${T.accent}18` : "transparent" }}
          {...soltar}
          onClick={() => it.carpeta && alternar(it.id)}
          onMouseEnter={(e) => { if (!encima) e.currentTarget.style.background = T.panelAlt; }}
          onMouseLeave={(e) => { if (!encima) e.currentTarget.style.background = "transparent"; }}>
          <span style={{ width: 12, color: T.textFaint, fontSize: 10, flexShrink: 0 }}>{it.carpeta ? (abierta ? "▼" : "▶") : ""}</span>
          {it.icono ? <img src={it.icono} alt="" width={16} height={16} style={{ flexShrink: 0 }} /> : <span>{it.carpeta ? "📁" : "📄"}</span>}
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: it.carpeta ? 600 : 400 }}>
            {it.nombre}
            {abierta && hijo?.items && <span style={{ fontWeight: 400, color: T.textFaint }}> · {hijo.items.length}</span>}
          </span>
          {it.ligada && (
            <span title={it.ligada.concepto} style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 10, background: `${T.accent}22`, color: T.accent, fontWeight: 600, whiteSpace: "nowrap" }}>
              {it.ligada.folio || "transacción"}
            </span>
          )}
          {!it.carpeta && <span style={{ fontSize: 11, color: T.textFaint, whiteSpace: "nowrap" }}>{fmtTam(it.tamano)}</span>}
          <span style={{ fontSize: 11, color: T.textFaint, width: 70, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMod(it.modificado)}</span>
          {it.carpeta && (
            <button type="button" title="Subir archivos a esta carpeta (también puedes arrastrarlos encima)"
              onClick={(e) => { e.stopPropagation(); elegirArchivos(it.id); }}
              style={{ border: "none", background: "transparent", color: T.textDim, cursor: "pointer", fontSize: 13, padding: "0 2px", width: 18 }}>⬆</button>
          )}
          {it.url && (
            <a href={it.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Abrir en Drive"
              style={{ color: T.accent, textDecoration: "none", fontSize: 12, width: 16, textAlign: "center" }}>↗</a>
          )}
        </div>
        {subiendo[it.id] && (
          <div style={{ fontSize: 11.5, padding: "2px 0 2px " + (30 + nivel * 18) + "px",
                        color: String(subiendo[it.id]).startsWith("⚠") ? T.amberDim : T.textDim }}>
            {subiendo[it.id]}
            {String(subiendo[it.id]).startsWith("⚠") && (
              <button type="button" onClick={() => setSubiendo((p) => { const n = { ...p }; delete n[it.id]; return n; })}
                style={{ marginLeft: 8, border: "none", background: "transparent", color: T.textFaint, cursor: "pointer" }}>✕</button>
            )}
          </div>
        )}
        {it.carpeta && abierta && (
          hijo?.cargando && !hijo?.items
            ? <div style={{ paddingLeft: 30 + nivel * 18, fontSize: 11.5, color: T.textFaint, padding: "3px 0 3px " + (30 + nivel * 18) + "px" }}>Cargando…</div>
            : hijo?.error
              ? <div style={{ fontSize: 11.5, color: T.red, padding: "3px 0 3px " + (30 + nivel * 18) + "px" }}>{hijo.error}</div>
              : hijo?.items && !hijo.items.length
                ? <div style={{ fontSize: 11.5, color: T.textFaint, fontStyle: "italic", padding: "3px 0 3px " + (30 + nivel * 18) + "px" }}>Vacía</div>
                : (hijo?.items || []).map((h) => fila(h, nivel + 1))
        )}
      </div>
    );
  };

  const r = nodos.raiz;
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <span style={{ fontSize: 12, color: T.textDim, flex: 1 }}>
          📁 <b>Programaciones de Pago {unidad}</b>
          {raiz && <> · <a href={`https://drive.google.com/drive/folders/${raiz}`} target="_blank" rel="noreferrer" style={{ color: T.accent }}>abrir en Drive ↗</a></>}
        </span>
        {abiertas.size > 0 && <Button variant="ghost" onClick={() => setAbiertas(new Set())}>Contraer todo</Button>}
        <Button variant="ghost" onClick={() => setRecarga((n) => n + 1)} disabled={r?.cargando}>{r?.cargando ? "Cargando…" : "Actualizar"}</Button>
      </div>
      {r?.error && <div style={{ color: T.red, fontSize: 12, marginBottom: 8 }}>{r.error}</div>}
      {r?.cargando && !r?.items && <div style={{ fontSize: 12, color: T.textFaint, padding: 8 }}>Leyendo Drive…</div>}
      {r?.items && (
        <div style={{ border: `1px solid ${T.borderSoft}`, borderRadius: 8, padding: 4, maxHeight: "65vh", overflowY: "auto" }}>
          {!r.items.length && <div style={{ fontSize: 12, color: T.textFaint, padding: 8 }}>La carpeta está vacía.</div>}
          {r.items.map((it) => fila(it, 0))}
        </div>
      )}
      <input ref={inputRef} type="file" multiple style={{ display: "none" }}
        onChange={(e) => subirA(destinoRef.current, e.target.files)} />
      <div style={{ fontSize: 11, color: T.textFaint, marginTop: 6 }}>
        ⬆ sube archivos a esa carpeta; también puedes arrastrarlos desde tu computadora y soltarlos sobre la carpeta (máx. {MAX_MB} MB c/u).
        Las etiquetas azules marcan carpetas ligadas a una transacción (pasa el cursor para ver el concepto).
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
  const [vista, setVista] = useState("arbol");

  useEffect(() => { companiasConDrive().then((s) => setHabilitada(s.has(unidad))); setFilas(null); }, [unidad]);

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
      setElegidas(Object.fromEntries(res.filter((f) => f.propuesta).map((f) => [f.clave, f.propuesta])));
    } catch (e) { setError(e.message || String(e)); }
    setAvance("");
  };

  const ligarElegidas = async () => {
    const lista = Object.entries(elegidas).filter(([, tx]) => tx);
    const usadas = new Set(); const dup = lista.filter(([, tx]) => (usadas.has(tx) ? true : (usadas.add(tx), false)));
    if (dup.length) { setError("Elegiste la misma transacción para dos carpetas. Deja solo una."); return; }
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
  const visibles = (filas || []).filter((f) => filtro === "todas" || (filtro === "propuestas" ? !!f.propuesta : !f.propuesta));
  const nElegidas = Object.values(elegidas).filter(Boolean).length;
  const th = { textAlign: "left", padding: "6px 8px", fontSize: 10.5, color: T.textFaint, textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", borderBottom: `1px solid ${T.borderSoft}`, fontSize: 12, verticalAlign: "top" };

  return (
    <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 700, flex: 1 }}>Carpetas en Drive</div>
        <Button variant={vista === "arbol" ? "primary" : "ghost"} onClick={() => setVista("arbol")}>Árbol</Button>
        <Button variant={vista === "ligar" ? "primary" : "ghost"} onClick={() => setVista("ligar")}>Escanear y ligar</Button>
      </div>
      {vista === "arbol" && <div style={{ marginTop: 12 }}><ArbolDrive unidad={unidad} /></div>}
      {vista === "ligar" && <>
      <div style={{ fontSize: 12, color: T.textDim, margin: "4px 0 12px", lineHeight: 1.5 }}>
        Recorre "Programaciones de Pago {unidad}" y propone a qué transacción corresponde cada carpeta que ya existe
        (por día, región, proveedor y concepto). Revisa y liga las que estén bien; nada se liga solo.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <Button onClick={escanear} disabled={!!avance || !!(ligando && ligando.hechas < ligando.total)}>{avance ? "Escaneando…" : filas ? "Volver a escanear" : "Escanear Drive"}</Button>
        {avance && <span style={{ fontSize: 12, color: T.textDim }}>{avance}</span>}
        {filas && (
          <>
            {[["propuestas", "Con propuesta"], ["sin", "Sin propuesta"], ["todas", "Todas"]].map(([k, l]) => (
              <Button key={k} variant={filtro === k ? "primary" : "ghost"} onClick={() => setFiltro(k)}>
                {l} ({k === "todas" ? filas.length : filas.filter((f) => (k === "propuestas" ? !!f.propuesta : !f.propuesta)).length})
              </Button>
            ))}
            <div style={{ flex: 1 }} />
            <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
              Copiar también los archivos de la app
            </label>
            <Button onClick={ligarElegidas} disabled={!nElegidas || !!(ligando && ligando.hechas < ligando.total)}>Ligar seleccionadas ({nElegidas})</Button>
          </>
        )}
      </div>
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
            <thead><tr><th style={th}>Carpeta en Drive</th><th style={th}>Transacción</th></tr></thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.clave}>
                  <td style={{ ...td, width: "45%" }}>
                    <a href={f.carpeta.url} target="_blank" rel="noreferrer" style={{ color: T.accent }}>📁 {f.ruta}</a>
                    {f.carpeta.nivel === "proveedor" && f.archivos > 0 && (
                      <div style={{ fontSize: 10.5, color: T.textFaint }}>{f.archivos} archivo(s) directo en la carpeta del proveedor</div>
                    )}
                  </td>
                  <td style={td}>
                    {!f.opciones.length ? (
                      <span style={{ color: T.textFaint }}>No hay transacción de ese día, región y proveedor sin carpeta.</span>
                    ) : (
                      <select value={elegidas[f.clave] || ""} onChange={(e) => setElegidas((p) => ({ ...p, [f.clave]: e.target.value }))}
                        style={{ width: "100%", padding: "5px 6px", borderRadius: 6, border: `1px solid ${T.border}`, background: T.panel, color: T.text, fontSize: 12 }}>
                        <option value="">— No ligar —</option>
                        {f.opciones.map(({ t, score }) => (
                          <option key={t.id} value={t.id}>
                            {t.folio_transaccion || "(sin folio)"} · {t.concepto_detallado || "sin concepto"} · {fmtMonto(t)}{score >= 0.5 ? " ✓" : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>}
    </div>
  );
}
