/* v3.53.0 — Carpetas de Programaciones de Pago en Google Drive.
   La app no habla con Google directamente: llama a la función de Supabase
   "drive-programaciones", que arma la ruta
     raíz / [AAAA desde 2027] / MM-MES / DDMMAA / Región / 00000-PROVEEDOR (v3.75.0: sin subcarpeta de concepto)
   crea lo que falte, liga la carpeta a la transacción y copia sus archivos.
   Por ahora solo las compañías con raíz configurada (OSB, piloto). */
import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { T } from "../base/tema";
import { Button, TextInput, Select } from "../base/ui";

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
/* v3.95.0: de 3 en 3 (antes una por una). */
export async function sincronizarCarpetas(ids, alAvanzar, enParalelo = 3) {
  const res = { total: ids.length, hechas: 0, ok: 0, fallas: [] };
  let i = 0;
  const trabajador = async () => {
    while (i < ids.length) {
      const id = ids[i++];
      try { await invocarDrive({ accion: "sincronizar", transaccion_id: id }); res.ok++; }
      catch (e) { res.fallas.push({ id, error: e.message || String(e) }); }
      res.hechas++;
      alAvanzar?.({ ...res, fallas: [...res.fallas] });
    }
  };
  await Promise.all(Array.from({ length: Math.min(enParalelo, ids.length) }, trabajador));
  return res;
}

/* v3.85.0: transacciones de la compañía con carpeta ligada que tienen archivos que todavía no
   están copiados en ella (los de la transacción y los de su Solicitud). Misma regla que Sincronizar. */
const CATS_COPIA = ["factura", "xml", "cotizacion", "soporte", "comprobante", "rep", "spp"];
async function enTrozos(ids, fn, n = 150) {
  const out = [];
  for (let i = 0; i < ids.length; i += n) out.push(...((await fn(ids.slice(i, i + n))) || []));
  return out;
}
export async function transaccionesConPendientesDrive(unidad) {
  const { data: ligas, error } = await supabase.from("drive_prog_carpetas").select("transaccion_id").eq("unidad", unidad).limit(5000);
  if (error) throw error;
  const txIds = [...new Set((ligas || []).map((x) => x.transaccion_id))];
  if (!txIds.length) return [];
  const txs = await enTrozos(txIds, async (ids) => (await supabase.from("transacciones").select("id, folio_transaccion, solicitud_id, solicitud_concepto_id").in("id", ids)).data);
  const conArchivo = (q) => q.neq("estado", "por_borrar").or("drive_file_id.not.is.null,storage_path.not.is.null");
  const propios = await enTrozos(txIds, async (ids) => (await conArchivo(supabase.from("adjuntos").select("id, entidad_id")
    .eq("entidad", "transaccion").in("entidad_id", ids).in("categoria", CATS_COPIA).eq("vinculado_drive", false))).data);
  const solIds = [...new Set(txs.map((t) => t.solicitud_id).filter(Boolean))];
  const conIds = [...new Set(txs.map((t) => t.solicitud_concepto_id).filter(Boolean))];
  const deSol = solIds.length ? await enTrozos(solIds, async (ids) => (await conArchivo(supabase.from("adjuntos").select("id, entidad_id").eq("entidad", "solicitud").in("entidad_id", ids))).data) : [];
  const deCon = conIds.length ? await enTrozos(conIds, async (ids) => (await conArchivo(supabase.from("adjuntos").select("id, entidad_id").eq("entidad", "solicitud_concepto").in("entidad_id", ids))).data) : [];
  const copiados = await enTrozos(txIds, async (ids) => (await supabase.from("drive_prog_archivos").select("transaccion_id, adjunto_id").in("transaccion_id", ids)).data);
  const hechos = new Set(copiados.map((c) => `${c.transaccion_id}|${c.adjunto_id}`));
  const res = [];
  for (const t of txs) {
    const adjs = [
      ...propios.filter((a) => a.entidad_id === t.id),
      ...deSol.filter((a) => a.entidad_id === t.solicitud_id),
      ...deCon.filter((a) => a.entidad_id === t.solicitud_concepto_id),
    ];
    const faltan = adjs.filter((a) => !hechos.has(`${t.id}|${a.id}`)).length;
    if (faltan) res.push({ id: t.id, folio: t.folio_transaccion || "", faltan });
  }
  return res.sort((a, b) => a.folio.localeCompare(b.folio));
}

/* Botón para poner al día todas las carpetas de la compañía de una vez. */
function PonerAlDiaDrive({ unidad, transacciones = [] }) {
  const [estado, setEstado] = useState(null);   // { fase, total, hechas, ok, fallas, faltan }
  const correr = async () => {
    setEstado({ fase: "buscando" });
    try {
      const pend = await transaccionesConPendientesDrive(unidad);
      if (!pend.length) { setEstado({ fase: "listo", total: 0, ok: 0, fallas: [], archivos: 0 }); return; }
      const archivos = pend.reduce((s, x) => s + x.faltan, 0);
      if (!window.confirm(`${pend.length} transacción(es) de ${unidad} tienen ${archivos} archivo(s) que no están en su carpeta de Drive.\n\n¿Copiarlos ahora? Puede tardar unos minutos; no cierres la página.`)) { setEstado(null); return; }
      const folioDe = new Map(pend.map((x) => [x.id, x.folio]));
      setEstado({ fase: "copiando", total: pend.length, hechas: 0, ok: 0, fallas: [], archivos });
      const fallas = [];
      let ok = 0, hechas = 0;
      for (const x of pend) {
        try {
          const r = await invocarDrive({ accion: "sincronizar", transaccion_id: x.id });
          if (r?.errores?.length) fallas.push(`${folioDe.get(x.id)}: ${r.errores[0]}`); else ok++;
        } catch (e) { fallas.push(`${folioDe.get(x.id)}: ${e.message || e}`); }
        hechas++;
        setEstado({ fase: "copiando", total: pend.length, hechas, ok, fallas: [...fallas], archivos });
      }
      setEstado({ fase: "listo", total: pend.length, hechas, ok, fallas, archivos });
    } catch (e) { setEstado({ fase: "error", texto: e.message || String(e) }); }
  };
  const ocupado = estado?.fase === "buscando" || estado?.fase === "copiando";
  return (
    <>
      <Button variant="ghost" disabled={ocupado} onClick={correr}
        title="Copia a la carpeta de Drive de cada transacción ligada los archivos que todavía no están en ella">
        {ocupado ? (estado.fase === "buscando" ? "Buscando pendientes…" : `Copiando ${estado.hechas} de ${estado.total}…`) : "⇪ Poner al día carpetas"}
      </Button>
      {estado && !ocupado && (
        <div style={{ flexBasis: "100%", fontSize: 12.5, marginTop: 6, color: estado.fase === "error" || estado.fallas?.length ? T.red : T.green }}>
          {estado.fase === "error" ? `No se pudo: ${estado.texto}`
            : !estado.total ? "Todas las carpetas ligadas ya tienen sus archivos."
            : `Listo: ${estado.ok} de ${estado.total} transacción(es) al día.`}
          {estado.fallas?.length > 0 && (
            <div style={{ marginTop: 4, color: T.textDim }}>
              Con problema ({estado.fallas.length}):
              {estado.fallas.slice(0, 8).map((f, i) => <div key={i}>· {f}</div>)}
              {estado.fallas.length > 8 && <div>· …y {estado.fallas.length - 8} más</div>}
            </div>
          )}
          <button type="button" onClick={() => setEstado(null)} style={{ marginLeft: 8, border: "none", background: "transparent", color: T.accent, cursor: "pointer", fontSize: 12 }}>cerrar</button>
        </div>
      )}
    </>
  );
}

/* Recuadro en el detalle de la transacción. */
export function CarpetaDrivePanel({ transaccion, onFolioCompra }) {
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
  const [reconocer, setReconocer] = useState(false);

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
    // v3.136.0: al ligar, el folio de compra SAE sale del nombre del PDF de la compra (P…, no PO).
    if (r.folio_compra_puesto) partes.push(`folio de compra SAE ${r.folio_compra_puesto} tomado del archivo de la compra`);
    else if (r.compras_en_carpeta?.length > 1) partes.push(`la carpeta tiene ${r.compras_en_carpeta.length} compras (${r.compras_en_carpeta.join(", ")}): captura a mano cuál es el folio de esta`);
    else if (r.folio_compra_actual && r.compras_en_carpeta?.[0] && r.folio_compra_actual.toUpperCase() !== r.compras_en_carpeta[0]) partes.push(`ojo: el folio de compra es ${r.folio_compra_actual} y el archivo de la compra dice ${r.compras_en_carpeta[0]}`);
    return { tono: r.errores?.length ? "amber" : "ok", texto: partes.join(" · ") + (r.errores?.length ? `. No se pudo copiar: ${r.errores.join("; ")}` : ".") };
  };
  const correr = async (etiqueta, fn) => {
    setTrabajando(etiqueta); setAviso(null);
    try {
      const r = await fn();
      if (r) setAviso(resumen(r));
      // v3.136.1: el folio tomado del archivo de la compra también va al formulario abierto.
      if (r?.folio_compra_puesto) onFolioCompra?.(r.folio_compra_puesto);
      await leer();
    }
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
    setLigando(false); setLiga(""); setReconocer(true); return r;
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
          <Button type="button" variant="ghost" disabled={!!trabajando} onClick={() => setReconocer(true)}
            title="Registrar como adjuntos los archivos que ya están en la carpeta (sin copiarlos)">Reconocer archivos</Button>
        )}
        {carpeta && !ligando && (
          <Button type="button" variant="ghost" disabled={!!trabajando} onClick={desligar} title="Quitar la liga (no borra nada en Drive)">Desligar</Button>
        )}
        {reconocer && carpeta && (
          <ReconocerArchivosModal unidad={t.unidad_detectada} tx={t} alCerrar={() => setReconocer(false)}
            alTerminar={() => window.dispatchEvent(new CustomEvent("adjuntos-cambiaron", { detail: { transaccionId: t.id } }))} />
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
                : <>
                    {c.ligada_a && <span style={{ fontSize: 11, color: T.textFaint }}>ya guarda otra transacción</span>}
                    <Button type="button" variant="ghost" disabled={!!trabajando} onClick={() => ligar(c.id)}>{c.ligada_a ? "Agregar aquí" : "Ligar esta"}</Button>
                  </>}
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
    const m = sinFechaProv(e.proveedor.nombre).match(/(\d{1,6})\s*[-\s]\s*([^)]*)/);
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

/* ======================================================================
   v3.67.0 — Crear transacción a partir de una carpeta de Drive, leyendo la
   compra de Aspel SAE en PDF que ya está en la carpeta.
   ====================================================================== */
let pdfjsPromesa = null;
async function pdfjs() {
  if (!pdfjsPromesa) {
    pdfjsPromesa = Promise.all([import("pdfjs-dist/legacy/build/pdf"), import("pdfjs-dist/legacy/build/pdf.worker.entry")])
      .then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default || w; return m; })
      .catch((e) => { pdfjsPromesa = null; throw new Error("No se pudo cargar la herramienta de PDF. Revisa tu conexión y vuelve a intentar. (" + (e?.message || e) + ")"); });
  }
  return pdfjsPromesa;
}
/* v3.68.0: lee la compra de Aspel SAE o la Solicitud de Pago a Proveedores (CTXRGI_COM_005). */
export async function leerDocumentoPagoPdf(bytes) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const items = [];
  for (let n = 1; n <= Math.min(doc.numPages, 4); n++) {
    const c = await (await doc.getPage(n)).getTextContent();
    for (const i of c.items) items.push({ str: i.str, x: i.transform[4], y: i.transform[5] - (n - 1) * 10000 });
  }
  const a = parseCompraAspel(items);
  if (a.ok) return { ...a, tipo: "aspel" };
  const b = parseSolicitudPago(items);
  if (b.ok) return b;
  return { ok: false, error: "No es una compra de Aspel SAE ni una Solicitud de Pago a Proveedores." };
}
/* Solicitud de Pago a Proveedores (formato CTXRGI_COM_005) → datos de la transacción. */
function parseSolicitudPago(items) {
  const its = items.filter((i) => String(i.str || "").trim()).map((i) => ({ ...i, s: String(i.str).replace(/\s+/g, " ").trim() }));
  const todo = its.map((i) => i.s).join(" ");
  if (!/SOLICITUD\s+DE\s+PAGO\s+A\s+PROVEEDORES/i.test(todo)) return { ok: false, error: "No parece una Solicitud de Pago a Proveedores." };
  const filas = [];
  for (const it of [...its].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const f = filas.find((r) => Math.abs(r.y - it.y) <= 3);
    if (f) f.items.push(it); else filas.push({ y: it.y, items: [it] });
  }
  filas.forEach((r) => r.items.sort((a, b) => a.x - b.x));
  const sinAc = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const izq = (r, lim = 150) => r.items.filter((i) => i.x < lim).map((i) => i.s).join(" ");
  const der = (r, lim = 150) => r.items.filter((i) => i.x >= lim).map((i) => i.s).join(" ").trim();
  const valor = (re, lim = 150) => { const r = filas.find((f) => re.test(sinAc(izq(f, lim)))); return r ? der(r, lim) : ""; };
  const num = (s) => { const v = Number(String(s || "").replace(/[$,\s]/g, "")); return Number.isFinite(v) ? v : null; };
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const fecha = (s) => {
    const t = sinAc(s);
    let m = t.match(/(\d{1,2})\s*(?:de\s*)?([a-z]+)\s*(?:de\s*|del\s*)?(\d{4})/);
    if (m) { const k = MESES.findIndex((x) => x.startsWith(m[2].slice(0, 3))); if (k >= 0) return `${m[3]}-${String(k + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
    m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
  };
  const r = { ok: true, tipo: "spp", avisos: [] };
  r.folio_spp = valor(/^folio$/) || null;
  r.fecha_elaboracion = fecha(valor(/elaboracion/));
  r.fecha_pago = fecha(valor(/^fecha de pago/));
  r.zona_txt = valor(/^zona$/) || null;
  r.proyecto_txt = valor(/^proyecto$/) || null;
  r.responsable = valor(/^de proyecto/) || valor(/^responsable/) || null;
  r.solicitante = valor(/^solicitante/) || null;
  r.lugar = valor(/adquisicion/) || null;
  const mon = sinAc(valor(/tipo de moneda/, 200));
  r.moneda = /dolar|usd|dll/.test(mon) ? "USD" : "MXN";
  r.condiciones = valor(/condiciones de pago/, 200) || null;
  const saeTxt = valor(/numero de proveedor/, 230);
  r.sae = /\d/.test(saeTxt) ? String(Number(saeTxt.replace(/\D/g, ""))) : null;
  r.proveedor_nombre = valor(/^nombre o denominacion/, 250) || null;
  r.banco = valor(/^banco$/, 250) || null;
  r.sucursal = valor(/^sucursal/, 250) || null;
  r.cuenta = (valor(/^cuenta bancaria/, 250).match(/\d{6,}/) || [])[0] || null;
  r.referencia_bancaria = valor(/^referencia bancaria/, 250) || null;
  r.clabe = (valor(/^clabe/, 250).replace(/\s/g, "").match(/\d{18}/) || [])[0] || null;
  r.rfc = (todo.match(/\b([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})\b/) || [])[1] || null;
  // Concepto de pago: puede ocupar varias líneas ("Concepto" / "de Pago" a la izquierda)
  const iCon = filas.findIndex((f) => /^concepto/.test(sinAc(izq(f, 80))));
  const lineasCon = [];
  if (iCon >= 0) for (let i = iCon; i < filas.length && i < iCon + 4; i++) {
    const l = sinAc(izq(filas[i], 80));
    if (i > iCon && l && !/^de pago/.test(l)) break;
    const t = der(filas[i], 80); if (t) lineasCon.push(t);
  }
  r.concepto_pago = lineasCon.join(" ") || null;
  // Tabla de partidas: columnas por la posición de los encabezados
  const iEnc = filas.findIndex((f) => f.items.some((i) => /^SUBTOTAL$/i.test(i.s)));
  const iFin = filas.findIndex((f) => f.items.some((i) => /TOTAL A PAGAR/i.test(i.s)));
  r.renglones = [];
  if (iEnc >= 0) {
    const cols = {};
    for (const i of filas[iEnc].items) {
      const k = sinAc(i.s).replace(/\s+/g, " ");
      const nom = { "cantidad": "cantidad", "p.u": "pu", "subtotal": "subtotal", "iva": "iva", "ret isr": "ret_isr", "ret iva": "ret_iva", "total": "total" }[k];
      if (nom) cols[nom] = i.x;
      if (/descripcion/.test(k)) cols.desc = i.x;
    }
    const xs = Object.entries(cols).filter(([k]) => k !== "desc");
    for (let i = iEnc + 1; i < (iFin >= 0 ? iFin : filas.length); i++) {
      const ren = { desc: [] };
      for (const it of filas[i].items) {
        if (/^-?[\d,]+(\.\d+)?$/.test(it.s) && it.x > (cols.desc || 90) + 100) {
          const [k] = xs.reduce((a, b) => (Math.abs(b[1] - it.x) < Math.abs(a[1] - it.x) ? b : a));
          ren[k] = num(it.s);
        } else if (it.x >= (cols.desc || 90) - 5 && it.x < (cols.cantidad || 240)) ren.desc.push(it.s);
      }
      if (ren.total != null || ren.subtotal != null) r.renglones.push({ ...ren, descripcion: ren.desc.join(" ") });
    }
  }
  const suma = (k) => { const v = r.renglones.reduce((s, x) => s + (x[k] || 0), 0); return Math.round(v * 100) / 100; };
  r.subtotal = suma("subtotal"); r.iva = suma("iva"); r.ret_isr = suma("ret_isr"); r.ret_iva = suma("ret_iva");
  const totFila = iFin >= 0 ? filas[iFin].items.map((i) => i.s).filter((s) => /^[\d,]+\.\d+$/.test(s)).pop() : null;
  r.total = totFila ? num(totFila) : suma("total");
  r.concepto = [...new Set(r.renglones.map((x) => x.descripcion).filter(Boolean))].join(" / ") || r.concepto_pago || null;
  const esperado = (r.subtotal || 0) + (r.iva || 0) - (r.ret_isr || 0) - (r.ret_iva || 0);
  if (r.subtotal && Math.abs(esperado - (r.total || 0)) > 0.05) r.avisos.push(`Subtotal + IVA − retenciones (${esperado.toFixed(2)}) no cuadra con el Total a pagar (${(r.total || 0).toFixed(2)}).`);
  if (!r.total) r.avisos.push("No encontré el Total a pagar.");
  if (!r.sae) r.avisos.push("La solicitud no trae número de proveedor de Aspel SAE: el proveedor se busca por CLABE o por nombre.");
  return r;
}

/* Compra de Aspel SAE ("Emisión de compras") → datos de la transacción.
   Recibe los textos del PDF con su posición; arma renglones por altura. */
function parseCompraAspel(items) {
  const filas = [];
  for (const it of items.filter((i) => String(i.str || "").trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const f = filas.find((r) => Math.abs(r.y - it.y) <= 3);
    if (f) f.items.push(it); else filas.push({ y: it.y, items: [it] });
  }
  const lineas = filas.sort((a, b) => b.y - a.y)
    .map((r) => r.items.sort((a, b) => a.x - b.x).map((i) => String(i.str).replace(/\s+/g, " ").trim()).join("  "));
  const texto = lineas.join("\n");
  const sinEsp = (s) => String(s || "").replace(/\s+/g, "");
  const num = (s) => { const v = Number(String(s || "").replace(/[$,\s]/g, "")); return Number.isFinite(v) ? v : null; };
  const fecha = (s) => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const buscar = (re) => { for (const l of lineas) { const m = l.match(re); if (m) return m; } return null; };

  const esCompra = /Emisi[oó]n\s*de\s*compras/i.test(texto) || (/\bCOMPRA\b/.test(texto) && /PROVEEDOR\s*:/i.test(texto));
  if (!esCompra) return { ok: false, error: "Este PDF no parece una compra de Aspel SAE (no trae \"Emisión de compras\")." };

  const r = { ok: true, avisos: [] };
  /* v3.108.0: CTM imprime dos formatos: RECEPCIÓN (PQ…, la compra que se paga) y ORDEN DE COMPRA (PO…).
     En la recepción el número va en el renglón siguiente a "Numero :". */
  r.tipo_doc = /ORDEN\s+DE\s+COMPRA/i.test(lineas.slice(0, 3).join(" ")) && !/RECEPCI[OÓ]N/i.test(lineas.slice(0, 3).join(" ")) ? "orden" : "recepcion";
  r.folio_compra = buscar(/N[uú]mero\s*:\s+([A-Z]{0,3}\d{3,})/i)?.[1]
    || (() => { const i = lineas.findIndex((l) => /N[uú]mero\s*:\s*$/i.test(l)); return i >= 0 ? ((lineas[i + 1] || "").match(/^([A-Z]{1,3}\d{4,})\b/) || [])[1] : null; })()
    || (r.tipo_doc === "orden" ? buscar(/\b(PO\d{5,})\b/)?.[1] : null)
    || null;
  r.orden_compra = r.tipo_doc === "recepcion" ? buscar(/Orden\s*de\s*Compra\s*:\s+(PO\d{4,})/i)?.[1] || null : r.folio_compra;
  r.fecha_recepcion = fecha(buscar(/Fecha\s*Recepci[oó]n\s*:\s+(\d{2}\/\d{2}\/\d{4})/i)?.[1]);
  const mSae = texto.match(/PROVEEDOR\s*:\s*\(\s*(\d{1,6})\s*\)/i);
  r.sae = mSae ? String(Number(mSae[1])) : null;
  const iProv = lineas.findIndex((l) => /^PROVEEDOR\s*:/i.test(l));
  if (iProv >= 0) {
    const sig = lineas[iProv + 1] || "";
    r.proveedor_nombre = sig.split(/\s{2,}|Emisi[oó]n\s*de\s*compras|FECHA\s*PAGO/i)[0].trim() || null;
  }
  r.fecha_pago = fecha(buscar(/FECHA\s*PAGO\s*:\s+(\d{2}\/\d{2}\/\d{4})/i)?.[1]);
  r.tipo_cambio = num(buscar(/TIPO\s*DE\s*CAMBIO\s*:\s+([\d.,]+)/i)?.[1]);
  r.rfc = buscar(/R\.?F\.?C\.?\s*:\s*([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})\b/)?.[1] || null;
  r.banco = (buscar(/BANCO\s*NAC\s*:\s+([^\s].*?)(?:\s{2,}|$)/i)?.[1] || buscar(/\bBANCO\s*:\s+([A-Z][^\s].*?)(?:\s{2,}|$)/i)?.[1] || "").trim() || null;
  r.cuenta_bancaria = buscar(/CTA\.?\s*BANCARIA\s*:\s*(\d{6,})/i)?.[1] || null;
  r.clabe = (texto.match(/CLABE\s*INT\s*:\s*(\d{18})/i) || texto.replace(/ {2,}/g, " ").match(/CLABE\s*INT\s*:\s*(\d{18})/i) || [])[1] || null;
  r.cuenta_contable = buscar(/CUENTA\s*CONTABLE\s*:\s*([\d-]+)/i)?.[1] || null;
  r.referencia = (buscar(/REFERENCIA\s*PROVEEDOR\s*:\s+(\S+)/i)?.[1] || "").trim().replace(/,+$/, "") || null;
  // Una recepción puede juntar varias facturas: "42125,42147,42178".
  r.referencias = [...new Set(String(r.referencia || "").split(/[,;/]+/).map((x) => x.trim()).filter(Boolean))];

  // Partidas: renglones que terminan en 6 números (O.Imp, R.ISR, R.IVA, IVA %, C. unitario, importe).
  const RE_REN = /^(?:(\d[\d.,]*)\s+)?(?:PROYECTO:\s+)?(\S+)\s+(.*?)\s+(\S+)\s+(-?[\d,]+\.\d+)\s+(-?[\d,]+\.\d+)\s+(-?[\d,]+\.\d+)\s+(-?[\d,]+\.\d+)\s+(-?[\d,]+\.\d+)\s+(-?[\d,]+\.\d+)$/;
  r.renglones = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i].replace(/\s{2,}/g, " ");
    const m = l.match(RE_REN);
    if (!m) continue;
    let clave = m[2];
    const sig = (lineas[i + 1] || "").trim();
    if (/-$/.test(clave) && /^[\dA-Z-]{2,}$/.test(sig)) { clave += sig; i++; }
    r.renglones.push({
      proyecto: /PROYECTO:/i.test(l), clave, descripcion: m[3].trim(), unidad: m[4],
      ret_isr_pct: num(m[6]), ret_iva_pct: num(m[7]), iva_pct: num(m[8]), unitario: num(m[9]), importe: num(m[10]),
    });
  }
  // Orden de compra: PART. CANTIDAD No.PARTE DESCRIPCIÓN UNIDAD COSTO SUBTOTAL
  if (r.tipo_doc === "orden") {
    const RE_PO = /^(\d+)\s+([\d.,]+)\s+(?:Funci[oó]n desconocida:\s+)?(.*?)\s+(\S+)\s+([\d,]+\.\d+)\s+([\d,]+\.\d+)$/;
    for (const l0 of lineas) {
      const m = l0.replace(/\s{2,}/g, " ").match(RE_PO);
      if (m) r.renglones.push({ proyecto: false, clave: "", descripcion: m[3].trim(), unidad: m[4], ret_isr_pct: 0, ret_iva_pct: 0, iva_pct: 16, unitario: num(m[5]), importe: num(m[6]) });
    }
  }
  /* Las retenciones vienen con signo negativo ("-1.25", "Ret Iva -699.30"): se toman en positivo. */
  r.renglones.forEach((x) => { x.ret_isr_pct = Math.abs(x.ret_isr_pct || 0); x.ret_iva_pct = Math.abs(x.ret_iva_pct || 0); });
  const conImporte = r.renglones.filter((x) => (x.importe || 0) !== 0);
  const cc = r.renglones.find((x) => /^CC-?\d+/i.test(x.clave));
  r.centro_costo = cc ? cc.clave.toUpperCase() : null;
  r.centro_costo_nombre = cc ? cc.descripcion : null;
  r.concepto = [...new Set(conImporte.map((x) => x.descripcion).filter(Boolean))].join(" / ") || null;

  const tot = (re) => { const m = buscar(re); return m ? num(m[1]) : null; };
  r.subtotal = tot(/^Sub\s*total\s*:?\s+(-?[\d,]+\.\d+)/i);
  r.iva = tot(/^I\.?V\.?A\.?\s*:?\s+(-?[\d,]+\.\d+)/i);
  r.total = tot(/^Total\s*:?\s+(-?[\d,]+\.\d+)/i);
  const retTxt = (re) => tot(re);
  r.ret_isr = retTxt(/^Ret(?:enci[oó]n)?\.?\s*I\.?S\.?R\.?\s+(-?[\d,]+\.\d+)/i);
  r.ret_iva = retTxt(/^Ret(?:enci[oó]n)?\.?\s*I\.?V\.?A\.?\s+(-?[\d,]+\.\d+)/i);
  if (r.ret_isr != null) r.ret_isr = Math.abs(r.ret_isr);
  if (r.ret_iva != null) r.ret_iva = Math.abs(r.ret_iva);
  if (r.ret_isr == null) { const v = conImporte.reduce((s, x) => s + (x.importe || 0) * (x.ret_isr_pct || 0) / 100, 0); r.ret_isr = v ? Math.round(v * 100) / 100 : 0; }
  if (r.ret_iva == null) { const v = conImporte.reduce((s, x) => s + (x.importe || 0) * (x.ret_iva_pct || 0) / 100, 0); r.ret_iva = v ? Math.round(v * 100) / 100 : 0; }
  const letra = lineas.find((l) => /\d{2}\/100/.test(l)) || "";
  r.moneda = /D[OÓ]LAR|USD|DLLS|U\.?S\.?D/i.test(letra) ? "USD" : /M\.?\s*N\.?|PESOS/i.test(letra) ? "MXN" : (r.tipo_cambio && r.tipo_cambio > 1 ? "USD" : "MXN");
  if (r.subtotal != null && r.total != null) {
    const esperado = (r.subtotal || 0) + (r.iva || 0) - (r.ret_isr || 0) - (r.ret_iva || 0);
    if (Math.abs(esperado - r.total) > 0.05) r.avisos.push(`Subtotal + IVA − retenciones (${esperado.toFixed(2)}) no cuadra con el Total (${r.total.toFixed(2)}): revisa el desglose.`);
  }
  if (!r.total) r.avisos.push("No encontré el Total en el PDF.");
  if (!r.sae) r.avisos.push("No encontré el número de proveedor (SAE).");
  return r;
}

const b64aBytes = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
/* Nombre de carpeta de proveedor ("00003 INTEGRON", "3-TELEFONOS…", "REVISANDO (00325-…)"),
   sin confundirlo con el mes ("12-DIC"), el año o el día ("Pagos CTM 151226"). */
/* v3.105.0: carpeta de proveedor con la fecha antepuesta ("101226 00351 LUIS BORIOLI"): la fecha se brinca. */
const FECHA_ANTES_PROV = /^\s*\d{6}\s*[-_\s]+\s*(?=\d{1,6}\s*[-_\s]+\s*\D)/;
const sinFechaProv = (n) => String(n || "").replace(FECHA_ANTES_PROV, "");
const esMesNombre = (n) => /^\s*\d{1,2}\s*[-_ ]\s*[A-Za-zÁÉÍÓÚáéíóú]{3,}\.?\s*$/.test(String(n || ""));
const esProvNombre = (n) => { const s = sinFechaProv(n); return /^\s*(REVISANDO\s*\(\s*)?\d{1,6}\s*[-\s]/i.test(s) && !esMesNombre(s) && !/\d{6}/.test(s) && !/^\d{4}$/.test(s.trim()); };
const sumarDias = (iso, d) => { const x = new Date(iso + "T12:00:00"); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const pareceCompra = (n) => /^[A-Z]{0,3}\d{5,}\.pdf$/i.test(n) || /compra|aspel|orden|^PP[_ -]|\bSPP\b|solicitud/i.test(n);

function CrearDesdeCarpetaModal({ unidad, carpeta, ruta, transacciones, proveedores, alCerrar, onCrear, alLigarExistente }) {
  /* v3.71.0: en una carpeta con varias compras, marca las que ya tienen transacción (por folio SAE
     en el nombre del PDF; "NO23026" = "N023026") y propone la primera libre. */
  const normFolio = (x) => String(x || "").toUpperCase().replace(/\.PDF$/i, "").replace(/O/g, "0").replace(/[^A-Z0-9]/g, "");
  const porFolio = new Map(transacciones.filter((t) => t.unidad_detectada === unidad && !t.cancelada_en && t.folio_compra_sae)
    .map((t) => [normFolio(t.folio_compra_sae), t]));
  const registradaPor = (nombre) => { const k = normFolio(nombre); return k.length >= 5 ? porFolio.get(k) || null : null; };
  const [archivos, setArchivos] = useState(null);
  const [elegido, setElegido] = useState("");
  const [leyendo, setLeyendo] = useState("");
  const [error, setError] = useState("");
  const [datos, setDatos] = useState(null);       // resultado del PDF
  const [origen, setOrigen] = useState("");       // nombre del PDF leído
  const [cat, setCat] = useState({ zonas: [], proyectos: [], cuentas: [] });
  const [todos, setTodos] = useState([]);
  const [arrastre, setArrastre] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    invocarDrive({ accion: "listar", unidad, carpeta: carpeta.id })
      .then((r) => {
        /* v3.114.0: también la factura (XML o PDF). Orden: compra, XML, otros PDF. */
        const pdfs = (r.items || []).filter((x) => !x.carpeta && (/pdf|xml/i.test(x.mime || "") || /\.(pdf|xml)$/i.test(x.nombre)));
        const peso = (x) => (pareceCompra(x.nombre) || esCompraP(x.nombre) ? 2 : /\.xml$/i.test(x.nombre) ? 1 : 0);
        pdfs.sort((a, b) => peso(b) - peso(a));
        setTodos(r.items || []);
        setArchivos(pdfs);
        const libre = pdfs.find((a) => !registradaPor(a.nombre)) || pdfs[0];
        if (libre) setElegido(libre.id);
      })
      .catch((e) => { setArchivos([]); setError(e.message || String(e)); });
    Promise.all([
      supabase.from("zonas").select("nombre, grupo").eq("unidad", unidad),
      supabase.from("proyectos").select("nombre, centro_costo").eq("unidad", unidad),
    ]).then(([z, p]) => setCat((c) => ({ ...c, zonas: z.data || [], proyectos: p.data || [] })));
  }, [unidad, carpeta.id]);

  /* v3.114.0: una factura también sirve. El XML del CFDI se lee exacto; si se elige el PDF de la
     factura y en la carpeta está su XML (mismo nombre), se usa el XML; si no, el PDF se lee con IA. */
  const deFactura = (c, como) => ({
    ok: true, tipo: "factura", como, avisos: [],
    total: c.total, subtotal: c.subtotal, iva: c.iva, ret_isr: c.ret_isr || 0, ret_iva: c.ret_iva || 0,
    moneda: String(c.moneda || "MXN").toUpperCase() === "USD" ? "USD" : "MXN",
    rfc: String(c.rfc || c.proveedor_rfc || "").toUpperCase().replace(/[^A-Z0-9&Ñ]/g, "") || null,
    proveedor_nombre: c.nombre || c.proveedor_nombre || null,
    referencia: c.folio || null, uuid: c.uuid || null, metodo: c.metodo || null, forma: c.forma || null,
    fecha_factura: c.fecha || null,
    concepto: (c.conceptos || []).map((x) => (typeof x === "string" ? x : x.descripcion)).filter(Boolean).slice(0, 4).join(" / ") || null,
  });
  const procesar = async (bytes, nombre) => {
    setError(""); setDatos(null);
    if (/\.xml$/i.test(nombre)) {
      const c = leerCfdiTexto(new TextDecoder().decode(bytes));
      if (!c) throw new Error(`${nombre}: no es el XML de un CFDI.`);
      if (c.tipo === "P") throw new Error(`${nombre}: es un complemento de pago (REP), no una factura.`);
      setDatos(deFactura(c, "XML del CFDI (lectura exacta)")); setOrigen(nombre); return;
    }
    const r = await leerDocumentoPagoPdf(bytes);
    if (r.ok) { setDatos(r); setOrigen(nombre); return; }
    // ¿Es una factura? Primero su XML en la carpeta.
    const base = baseNombre(nombre);
    const xml = todos.find((x) => !x.carpeta && /\.xml$/i.test(x.nombre) && baseNombre(x.nombre) === base);
    if (xml) {
      setLeyendo(`Leyendo ${xml.nombre}…`);
      const d = await invocarDrive({ accion: "descargar", unidad, archivo: xml.id });
      const c = leerCfdiTexto(new TextDecoder().decode(b64aBytes(d.base64)));
      if (c && c.tipo !== "P") { setDatos(deFactura(c, `XML de la factura (${xml.nombre})`)); setOrigen(nombre); return; }
    }
    setLeyendo(`Leyendo ${nombre} con IA… puede tardar unos segundos.`);
    let b = ""; for (let i = 0; i < bytes.length; i += 0x8000) b += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const { data, error: e } = await supabase.functions.invoke("leer-documento", { body: { archivo_base64: btoa(b), media_type: "application/pdf", modelo: "haiku" } });
    let msg = e?.message;
    if (e) { try { const j = await e.context?.json?.(); if (j?.error) msg = j.error; } catch { /* */ } }
    if (e || data?.error || !data?.datos) throw new Error(`${nombre}: no es una compra de Aspel ni una Solicitud de pago, y no se pudo leer como factura (${msg || data?.error || "sin datos"}).`);
    const f = deFactura(data.datos, `leído con IA (${data.modelo || "Haiku"}): revísalo`);
    f.avisos.push("Leído con IA: confirma importe, RFC y folio antes de guardar.");
    setDatos(f); setOrigen(nombre);
  };
  const leerDeDrive = async () => {
    const a = (archivos || []).find((x) => x.id === elegido);
    if (!a) return;
    setLeyendo(`Leyendo ${a.nombre}…`);
    try {
      const d = await invocarDrive({ accion: "descargar", unidad, archivo: a.id });
      await procesar(b64aBytes(d.base64), a.nombre);
    } catch (e) { setError(e.message || String(e)); }
    setLeyendo("");
  };
  const leerLocal = async (f) => {
    if (!f) return;
    setLeyendo(`Leyendo ${f.name}…`);
    try { await procesar(new Uint8Array(await f.arrayBuffer()), f.name); }
    catch (e) { setError(e.message || String(e)); }
    setLeyendo("");
  };

  // Datos de la ruta de la carpeta
  const nombres = [...ruta.map((x) => x.nombre), carpeta.nombre];
  const fechaRuta = nombres.map(fechaDeCarpeta).find((f) => f && Number(f.slice(5, 7)) >= 1 && Number(f.slice(5, 7)) <= 12) || "";
  const iProv = nombres.findIndex(esProvNombre);
  const regionRuta = iProv > 0 && !/\d{6}/.test(nombres[iProv - 1]) ? nombres[iProv - 1] : "";
  const esConcepto = iProv >= 0 && iProv < nombres.length - 1 && !RE_AUX.test(carpeta.nombre.trim());

  // Cuentas del proveedor para casar la CLABE
  /* Proveedor: por número SAE; si no, por la CLABE registrada; si no, por RFC o nombre. */
  const [provClabe, setProvClabe] = useState(null);
  useEffect(() => {
    setProvClabe(null);
    if (!datos?.clabe) return;
    supabase.from("proveedor_cuentas").select("proveedor_id, clabe").ilike("clabe", `%${datos.clabe.slice(-10)}%`)
      .then(({ data }) => {
        const ids = new Set((data || []).filter((c) => String(c.clabe || "").replace(/\D/g, "") === datos.clabe).map((c) => c.proveedor_id));
        setProvClabe(proveedores.find((p) => p.unidad === unidad && ids.has(p.id))?.id || null);
      });
  }, [datos?.clabe, unidad]);
  const provsU = proveedores.filter((p) => p.unidad === unidad);
  const provSae = datos?.sae ? provsU.find((p) => String(Number(String(p.id_sae || "").replace(/\D/g, "")) || "") === datos.sae) : null;
  const provRfc = !provSae && datos?.rfc ? provsU.find((p) => String(p.rfc || "").toUpperCase().replace(/[^A-Z0-9&Ñ]/g, "") === datos.rfc) : null;
  const provCla = !provSae && !provRfc && provClabe ? provsU.find((p) => p.id === provClabe) : null;
  const provNom = !provSae && !provRfc && !provCla && datos?.proveedor_nombre
    ? provsU.map((p) => ({ p, s: parecido(datos.proveedor_nombre, p.nombre) })).filter((x) => x.s >= 0.8).sort((a, b) => b.s - a.s)[0]?.p || null : null;
  const saeRuta = iProv >= 0 ? (sinFechaProv(nombres[iProv]).match(/(\d{1,6})/) || [])[1] : null;
  const provCarp = datos && !provSae && !provRfc && !provCla && !provNom && saeRuta
    ? provsU.find((p) => String(Number(String(p.id_sae || "").replace(/\D/g, "")) || "") === String(Number(saeRuta))) || null : null;
  const prov = provSae || provRfc || provCla || provNom || provCarp;
  const provDe = provSae ? `catálogo (SAE ${datos.sae})` : provRfc ? "catálogo (RFC)" : provCla ? "catálogo (CLABE)" : provNom ? "catálogo (nombre parecido: revísalo)" : provCarp ? `catálogo (SAE ${saeRuta} de la carpeta)` : "documento";
  useEffect(() => {
    if (!prov?.id) return;
    supabase.from("proveedor_cuentas").select("id, clabe, banco").eq("proveedor_id", prov.id)
      .then(({ data }) => setCat((c) => ({ ...c, cuentas: data || [] })));
  }, [prov?.id]);

  let seed = null, filas = [], dupes = [], ventana = null;
  if (datos) {
    const zonaDoc = datos.zona_txt ? cat.zonas.find((z) => normTxt(z.nombre) === normTxt(datos.zona_txt)) : null;
    const zonasReg = regionRuta ? cat.zonas.filter((z) => normTxt(z.grupo) === normTxt(regionRuta)) : [];
    const zona = zonaDoc || zonasReg.find((z) => normTxt(z.nombre) === normTxt(regionRuta)) || (zonasReg.length === 1 ? zonasReg[0] : null);
    const proyecto = (datos.centro_costo ? cat.proyectos.find((p) => String(p.centro_costo || "").toUpperCase() === datos.centro_costo) : null)
      || (datos.proyecto_txt ? cat.proyectos.find((p) => normTxt(p.nombre) === normTxt(datos.proyecto_txt)) : null);
    const cuenta = datos.clabe ? cat.cuentas.find((c) => String(c.clabe || "").replace(/\D/g, "") === datos.clabe) : null;
    const dia = fechaRuta || datos.fecha_pago || "";
    seed = {
      unidad_detectada: unidad,
      dia,
      proveedor_id: prov?.id || "", proveedor: prov?.nombre || datos.proveedor_nombre || "",
      cuenta_id: cuenta?.id || "",
      concepto_detallado: esConcepto ? carpeta.nombre : (datos.concepto || ""),
      importe: datos.total ?? "", subtotal: datos.subtotal, iva: datos.iva, ret_isr: datos.ret_isr || null, ret_iva: datos.ret_iva || null,
      moneda: datos.moneda === "USD" ? "USD" : "MXP",
      folio_compra_sae: datos.folio_compra || "", folio_factura: datos.referencia || "",
      banco_importado: datos.banco || null, clabe_importada: datos.clabe || null,
      zona: zona?.nombre || "", proyecto: proyecto?.nombre || "",
      ...(datos.solicitante ? { solicitante: datos.solicitante } : {}),
      ...(datos.metodo ? { metodo_pago: datos.metodo } : {}),
      ...(datos.forma ? { forma_pago: datos.forma } : {}),
      partida_id: "",
    };
    const f = (campo, valor, de, aviso) => filas.push({ campo, valor, de, aviso });
    f("Día de pago programado", dia, fechaRuta ? "carpeta" : "PDF",
      fechaRuta && datos.fecha_pago && datos.fecha_pago !== fechaRuta ? `El PDF dice FECHA PAGO ${datos.fecha_pago}; se usa el día de la carpeta.` : "");
    f("Proveedor", seed.proveedor, provDe, prov ? "" : datos.sae
      ? `SAE ${datos.sae} no está en el catálogo de ${unidad}: elígelo en el formulario.`
      : `"${datos.proveedor_nombre || "?"}" no está en el catálogo de ${unidad} (ni su CLABE): dalo de alta o elígelo en el formulario.`);
    f("Cuenta bancaria", cuenta ? `${cuenta.banco || ""} · ${cuenta.clabe}` : (datos.clabe ? `${datos.banco || ""} · ${datos.clabe}` : ""), cuenta ? "catálogo" : "PDF",
      datos.clabe && !cuenta ? "Esa CLABE no está registrada para el proveedor: elige o da de alta la cuenta." : "");
    f("Concepto", seed.concepto_detallado, esConcepto ? "carpeta" : "PDF", "");
    f("Importe (total)", datos.total != null ? fmtMonto({ importe: datos.total, moneda: seed.moneda }) : "", "PDF", "");
    f("Subtotal / IVA / Ret.", [datos.subtotal, datos.iva, datos.ret_isr, datos.ret_iva].map((v) => (v == null ? "—" : Number(v).toLocaleString("es-MX", { minimumFractionDigits: 2 }))).join(" / "), "PDF", "");
    if (datos.tipo === "factura") {
      f("Folio factura", seed.folio_factura, datos.como, "");
      f("UUID", datos.uuid || "", datos.como, "");
      f("RFC emisor", datos.rfc || "", datos.como, "");
      f("Folio compra SAE", "", "", "La factura no lo trae: captúralo en el formulario si hay compra.");
    } else if (datos.tipo === "aspel") {
      f("Folio compra SAE", seed.folio_compra_sae, "PDF", "");
      f("Folio factura", seed.folio_factura, "PDF (referencia proveedor)", "");
    } else {
      f("Solicitante", datos.solicitante || "", "PDF", "");
      if (datos.concepto_pago) f("Concepto de pago (SPP)", datos.concepto_pago, "PDF", "Solo informativo: no se guarda en la transacción.");
    }
    f("Zona", seed.zona, zonaDoc ? "PDF" : regionRuta ? `carpeta (${regionRuta})` : "",
      !zona && (datos.zona_txt || regionRuta) ? `"${datos.zona_txt || regionRuta}" no corresponde a una sola zona del catálogo: elígela.` : "");
    f("Proyecto", seed.proyecto, proyecto ? (datos.centro_costo && proyecto.centro_costo ? `centro de costo ${datos.centro_costo}` : "PDF") : "",
      !proyecto && (datos.centro_costo || datos.proyecto_txt)
        ? `${datos.centro_costo ? `El centro de costo ${datos.centro_costo} (${datos.centro_costo_nombre || ""})` : `El proyecto "${datos.proyecto_txt}"`} no está en el catálogo de proyectos de ${unidad}: elígelo.` : "");
    f("Partida", "", "", "Elígela en el formulario.");
    /* Posibles duplicados: el mismo folio de compra SAE siempre; mismo proveedor e importe
       solo si su día de pago cae cerca de las fechas del documento (recepción, pago, carpeta)
       y no trae ya OTRO folio SAE (sería otra compra: p. ej. el donativo del mes pasado). */
    const fechasDoc = [datos.fecha_recepcion, datos.fecha_elaboracion, datos.fecha_pago, fechaRuta].filter(Boolean).sort();
    ventana = fechasDoc.length ? { desde: sumarDias(fechasDoc[0], -20), hasta: sumarDias(fechasDoc[fechasDoc.length - 1], 20) } : null;
    const folio = String(seed.folio_compra_sae || "").trim().toUpperCase();
    dupes = transacciones.filter((t) => {
      if (t.unidad_detectada !== unidad || t.cancelada_en) return false;
      const fTx = String(t.folio_compra_sae || "").trim().toUpperCase();
      if (folio && fTx === folio) return true;
      if (prov ? t.proveedor_id !== prov.id : !(datos.proveedor_nombre && parecido(datos.proveedor_nombre, t.proveedor) >= 0.6)) return false;
      if (Math.abs((Number(t.importe) || 0) - (Number(datos.total) || 0)) >= 0.01) return false;
      if (folio && fTx && fTx !== folio) return false;
      if (!ventana || !t.dia) return false;
      return t.dia >= ventana.desde && t.dia <= ventana.hasta;
    }).slice(0, 5);
  }

  const zonaSoltar = {
    onDragOver: (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); setArrastre(true); } },
    onDragLeave: () => setArrastre(false),
    onDrop: (e) => { e.preventDefault(); setArrastre(false); leerLocal(e.dataTransfer.files?.[0]); },
  };

  return (
    <div onClick={alCerrar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} {...zonaSoltar}
        style={{ background: T.panel, border: `1px solid ${arrastre ? T.accent : T.border}`, borderRadius: 12, width: "min(820px, 100%)", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>➕ Crear transacción desde la carpeta</div>
          <div style={{ fontSize: 12.5, color: T.textDim, marginTop: 4 }}>{nombres.join(" › ")}</div>
        </div>
        <div style={{ overflowY: "auto", padding: "12px 18px", flex: 1 }}>
          {!datos && <>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>1. Elige el documento: compra de Aspel, Solicitud de pago o factura (PDF o XML)</div>
            {archivos === null && <div style={{ fontSize: 13, color: T.textFaint }}>Leyendo la carpeta…</div>}
            {archivos && !archivos.length && <div style={{ fontSize: 13, color: T.textFaint }}>No hay PDF en esta carpeta.</div>}
            {(archivos || []).map((a) => (
              <label key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 10px", borderRadius: 8, cursor: "pointer",
                       background: elegido === a.id ? `${T.accent}1f` : "transparent", borderBottom: `1px solid ${T.borderSoft}` }}>
                <input type="radio" name="pdf-aspel" checked={elegido === a.id} onChange={() => setElegido(a.id)} />
                <span style={{ fontSize: 14, flex: 1 }}>{a.nombre}</span>
                {registradaPor(a.nombre)
                  ? <span style={{ fontSize: 11, color: T.amberDim }}>ya registrada: {registradaPor(a.nombre).folio_transaccion || "(borrador)"}</span>
                  : pareceCompra(a.nombre) && <span style={{ fontSize: 11, color: T.green }}>parece documento de pago</span>}
                <span style={{ fontSize: 12, color: T.textFaint }}>{fmtTam(a.tamano)}</span>
              </label>
            ))}
            <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
              <Button onClick={leerDeDrive} disabled={!elegido || !!leyendo}>{leyendo || "Leer PDF elegido"}</Button>
              <Button variant="ghost" onClick={() => inputRef.current?.click()} disabled={!!leyendo}>Elegir PDF de mi computadora</Button>
              <span style={{ fontSize: 12, color: T.textFaint }}>…o arrastra el PDF a esta ventana.</span>
              <input ref={inputRef} type="file" accept="application/pdf,.pdf,.xml,text/xml,application/xml" style={{ display: "none" }} onChange={(e) => leerLocal(e.target.files?.[0])} />
            </div>
          </>}
          {error && <div style={{ fontSize: 13, color: T.red, marginTop: 10, lineHeight: 1.5 }}>{error}</div>}

          {datos && <>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              2. Revisa lo que se va a precargar <span style={{ fontWeight: 400, color: T.textFaint }}>· leído de {origen}</span>
              <button type="button" onClick={() => { setDatos(null); setError(""); }} style={{ marginLeft: 10, border: "none", background: "transparent", color: T.accent, cursor: "pointer", fontSize: 12 }}>usar otro PDF</button>
            </div>
            {dupes.length > 0 && (
              <div style={{ border: `1px solid ${T.amber}`, borderRadius: 8, padding: "8px 12px", marginBottom: 10, fontSize: 12.5 }}>
                <b style={{ color: T.amberDim }}>⚠ Ya hay transacciones parecidas</b> (mismo folio SAE, o mismo proveedor e importe con día de pago{ventana ? ` del ${ventana.desde} al ${ventana.hasta}` : ""} y sin otro folio SAE):
                {dupes.map((t) => (
                  <div key={t.id} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4 }}>
                    <span style={{ flex: 1 }}>{t.folio_transaccion || "(borrador)"} · {t.concepto_detallado || ""} · {fmtMonto(t)} · {t.dia || ""}{t.folio_compra_sae ? ` · SAE ${t.folio_compra_sae}` : ""}</span>
                    <Button variant="ghost" onClick={() => alLigarExistente?.(t)}>🔗 Ligar a esta</Button>
                  </div>
                ))}
              </div>
            )}
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <tbody>
                {filas.map((x) => (
                  <tr key={x.campo} style={{ borderBottom: `1px solid ${T.borderSoft}` }}>
                    <td style={{ padding: "6px 8px", color: T.textDim, whiteSpace: "nowrap", verticalAlign: "top" }}>{x.campo}</td>
                    <td style={{ padding: "6px 8px", fontWeight: 600, verticalAlign: "top" }}>
                      {x.valor || <span style={{ color: T.textFaint, fontWeight: 400 }}>—</span>}
                      {x.aviso && <div style={{ fontSize: 11.5, fontWeight: 400, color: T.amberDim, marginTop: 2 }}>{x.aviso}</div>}
                    </td>
                    <td style={{ padding: "6px 8px", fontSize: 11.5, color: T.textFaint, whiteSpace: "nowrap", verticalAlign: "top" }}>{x.de}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {datos.avisos.map((a) => <div key={a} style={{ fontSize: 12.5, color: T.amberDim, marginTop: 6 }}>⚠ {a}</div>)}
          </>}
        </div>
        <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center" }}>
          {datos && <span style={{ fontSize: 12, color: T.textFaint, flex: 1 }}>Se abre el formulario de Nueva transacción con estos datos; al guardarla, la carpeta queda ligada.</span>}
          <Button variant="ghost" onClick={alCerrar}>Cancelar</Button>
          {datos && <Button onClick={() => onCrear?.(seed, carpeta)}>Abrir formulario prellenado</Button>}
        </div>
      </div>
    </div>
  );
}

/* ======================================================================
   v3.108.0 — Crear las transacciones de un día a partir de sus carpetas.
   Recorre la carpeta del día (por omisión, mañana): en cada carpeta de
   proveedor busca la compra de Aspel (PDF que empieza con P) y la factura
   (XML del CFDI y su PDF), lee los datos y propone una transacción por
   compra. Nada se crea sin revisar: se crean como borradores ligados a su
   carpeta, con la compra y la factura ya registradas como adjuntos.
   ====================================================================== */
/* v3.111.0: la compra es el PDF que empieza con P, salvo las órdenes de compra (PO…), que no se toman.
   El nombre del archivo es el folio de la compra SAE. */
const esCompraP = (n) => /^P(?!O)[^.]*.*\.pdf$/i.test(String(n || "").trim());
const folioDeArchivo = (n) => String(n || "").trim().replace(/\.pdf$/i, "").trim().toUpperCase();
const esXml = (f) => /\.xml$/i.test(f.nombre) || /xml/i.test(f.mime || "");
const esPdf = (f) => /\.pdf$/i.test(f.nombre) || /pdf/i.test(f.mime || "");
const baseNombre = (n) => String(n || "").replace(/\.(pdf|xml)$/i, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fechaLocalISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mananaISO = () => { const d = new Date(); d.setDate(d.getDate() + 1); return fechaLocalISO(d); };
const r2c = (v) => Math.round((Number(v) || 0) * 100) / 100;

function leerCfdiTexto(xml) {
  try {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const tag = (n) => [...doc.getElementsByTagNameNS("*", n)];
    const comp = tag("Comprobante")[0];
    if (!comp) return null;
    const at = (el, n) => (el ? el.getAttribute(n) || "" : "");
    const emisor = tag("Emisor")[0];
    return {
      tipo: at(comp, "TipoDeComprobante").toUpperCase(),
      folio: [at(comp, "Serie"), at(comp, "Folio")].filter(Boolean).join("-"),
      total: Number(at(comp, "Total")) || 0,
      subtotal: r2c((Number(at(comp, "SubTotal")) || 0) - (Number(at(comp, "Descuento")) || 0)),
      ...(() => {
        const imp = [...comp.children].find((c) => c.localName === "Impuestos");
        if (!imp) return { iva: 0, ret_isr: 0, ret_iva: 0 };
        const ret = (cl) => r2c([...imp.getElementsByTagNameNS("*", "Retencion")].filter((x) => at(x, "Impuesto") === cl).reduce((s2, x) => s2 + (Number(at(x, "Importe")) || 0), 0));
        return { iva: Number(at(imp, "TotalImpuestosTrasladados")) || 0, ret_isr: ret("001"), ret_iva: ret("002") };
      })(),
      moneda: at(comp, "Moneda") || "MXN",
      metodo: at(comp, "MetodoPago"), forma: at(comp, "FormaPago"),
      rfc: at(emisor, "Rfc").toUpperCase(), nombre: at(emisor, "Nombre"),
      uuid: at(tag("TimbreFiscalDigital")[0], "UUID").toUpperCase(),
      fecha: at(comp, "Fecha").slice(0, 10),
      conceptos: tag("Concepto").map((c) => at(c, "Descripcion")).filter(Boolean),
    };
  } catch { return null; }
}

export function CrearDelDiaModal({ unidad, transacciones = [], proveedores = [], alCerrar, onCrearVarias }) {
  const [fecha, setFecha] = useState(mananaISO());
  const [avance, setAvance] = useState("");
  const [error, setError] = useState("");
  const [filas, setFilas] = useState(null);      // propuestas
  const [marcadas, setMarcadas] = useState(new Set());
  const [creando, setCreando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);

  const normFolio = (x) => String(x || "").toUpperCase().replace(/\.PDF$/i, "").replace(/O/g, "0").replace(/[^A-Z0-9]/g, "");
  const txU = transacciones.filter((t) => t.unidad_detectada === unidad && !t.cancelada_en);
  const porFolio = new Map(txU.filter((t) => t.folio_compra_sae).map((t) => [normFolio(t.folio_compra_sae), t]));
  const provsU = proveedores.filter((p) => p.unidad === unidad);
  const saeDe = (p) => String(Number(String(p.id_sae || "").replace(/\D/g, "")) || "");
  const rfcN = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9&Ñ]/g, "");

  const escanear = async () => {
    setError(""); setFilas(null); setResultado(null); setMarcadas(new Set());
    try {
      setAvance("Buscando la carpeta del día…");
      const cd = await invocarDrive({ accion: "carpeta_dia", unidad, fecha });
      if (!cd.carpeta) throw new Error(`No encontré la carpeta del ${fecha.split("-").reverse().join("/")} en Programaciones de Pago ${unidad}.`);
      setAvance(`Leyendo ${cd.carpeta.nombre}…`);
      const esc = await invocarDrive({ accion: "escanear_carpeta", unidad, carpeta: cd.carpeta.id });
      const entradas = esc.entradas || [];
      if (!entradas.length) throw new Error(`La carpeta ${cd.carpeta.nombre} no tiene carpetas de proveedor.`);
      const [z, p] = await Promise.all([
        supabase.from("zonas").select("nombre, grupo").eq("unidad", unidad),
        supabase.from("proyectos").select("nombre, centro_costo").eq("unidad", unidad),
      ]);
      const zonas = z.data || [], proyectos = p.data || [];
      /* v3.112.0: se revisa la carpeta del proveedor y sus subcarpetas (un nivel), pero cada una por
         separado: una compra solo usa los archivos de su propia carpeta. Así, en "03407-LEOPOLDO…" la
         compra de la raíz no toma nada de "SOPORTE F-22C42", y en "12003-INFORMATICA…" cada subcarpeta
         (PA062248, PA062249) es su propia transacción. */
      const lotes = [];
      for (const [i, e] of entradas.entries()) {
        if (!vivo.current) return;
        setAvance(`Revisando carpetas (${i + 1} de ${entradas.length}): ${e.proveedor.nombre}`);
        const listas = [{ carpeta: null, r: await invocarDrive({ accion: "listar", unidad, carpeta: e.proveedor.id }) }];
        for (const sc of e.subcarpetas || []) listas.push({ carpeta: sc, r: await invocarDrive({ accion: "listar", unidad, carpeta: sc.id }) });
        const archivos = listas.flatMap(({ carpeta, r }) => (r.items || []).filter((x) => !x.carpeta).map((x) => ({ ...x, sub: carpeta })));
        lotes.push({ e, archivos });
      }
      // Compras: PDF que empiezan con P.
      const tareas = lotes.flatMap(({ e, archivos }) => archivos.filter((f) => esCompraP(f.nombre))
        .map((f) => ({ e, archivos: archivos.filter((x) => (x.sub?.id || "") === (f.sub?.id || "")), f })));
      const sinCompra = lotes.filter(({ archivos }) => !archivos.some((f) => esCompraP(f.nombre)));
      const xmlCache = new Map();
      const leerXml = async (f) => {
        if (!xmlCache.has(f.id)) {
          xmlCache.set(f.id, invocarDrive({ accion: "descargar", unidad, archivo: f.id })
            .then((d) => leerCfdiTexto(new TextDecoder().decode(b64aBytes(d.base64)))).catch(() => null));
        }
        return xmlCache.get(f.id);
      };
      // 1) Leer todas las compras (recepciones PQ y órdenes PO).
      const leidas = [];
      for (const [i, { e, archivos, f }] of tareas.entries()) {
        if (!vivo.current) return;
        setAvance(`Leyendo compras (${i + 1} de ${tareas.length}): ${f.nombre}`);
        const base = { e, archivos, f, carpetaNombre: e.proveedor.nombre, region: e.region || "" };
        try {
          const d = await invocarDrive({ accion: "descargar", unidad, archivo: f.id });
          const datos = await leerDocumentoPagoPdf(b64aBytes(d.base64));
          leidas.push(datos.ok ? { ...base, datos } : { ...base, error: datos.error });
        } catch (err) { leidas.push({ ...base, error: err.message || String(err) }); }
      }
      // 2) Una orden de compra (PO) cuya recepción (PQ) está en el día se adjunta a ella como soporte.
      const poDe = new Map();
      leidas.forEach((l) => { if (l.datos?.tipo_doc === "orden" && l.datos.folio_compra) poDe.set(normFolio(l.datos.folio_compra), l); });
      const absorbidas = new Set();
      leidas.forEach((l) => {
        const oc = l.datos?.tipo_doc === "recepcion" && l.datos.orden_compra ? poDe.get(normFolio(l.datos.orden_compra)) : null;
        if (oc) { l.orden = oc; absorbidas.add(oc); }
      });
      const fmt$ = (v) => Number(v || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const out = [];
      for (const l of leidas) {
        if (absorbidas.has(l)) continue;
        const { e, archivos, f, datos } = l;
        const adjBase = [{ cat: "soporte", f }, ...(l.orden ? [{ cat: "soporte", f: l.orden.f }] : [])];
        const filaBase = { clave: f.id, e, f, carpetaNombre: l.carpetaNombre, region: l.region, avisos: [], adjuntos: [...adjBase] };
        if (l.error) { out.push({ ...filaBase, estado: "error", avisos: [l.error] }); continue; }
        const folioCompra = folioDeArchivo(f.nombre) || datos.folio_compra || "";
        const folioN = normFolio(folioCompra);
        const previas = txU.filter((t) => t.folio_compra_sae && normFolio(t.folio_compra_sae) === folioN);

        // Facturas: XML de ingreso del mismo lugar.
        const mismas = archivos.filter((x) => (x.sub?.id || "") === (f.sub?.id || ""));
        const candidatosXml = mismas.filter(esXml);
        const xmls = [];
        for (const x of candidatosXml) { const c = await leerXml(x); if (c && c.tipo !== "P") xmls.push({ x, c }); }
        const casaRef = (ref) => { const r = baseNombre(ref); return r.length >= 2 ? xmls.find(({ c }) => { const fo = baseNombre(c.folio); return fo && (fo === r || fo.endsWith(r) || r.endsWith(fo)); }) : null; };
        const comprasAqui = archivos.filter((x) => esCompraP(x.nombre) && !/^PO/i.test(x.nombre)).length || 1;
        const refs = datos.referencias || [];
        const pdfDe = (fx) => archivos.find((x) => esPdf(x) && x.id !== f.id && baseNombre(x.nombre) === baseNombre(fx.x.nombre))
          || archivos.find((x) => esPdf(x) && x.id !== f.id && fx.c.uuid && baseNombre(x.nombre).includes(fx.c.uuid.replace(/-/g, "")));
        let partes;   // [{ fac, importe, subtotal, iva, ret_isr, ret_iva }]
        const porRef = refs.length > 1 ? refs.map(casaRef) : [];
        const sumaXml = r2c(xmls.reduce((s2, x) => s2 + x.c.total, 0));
        if (comprasAqui === 1 && xmls.length > 1 && Math.abs(sumaXml - (datos.total || 0)) < 1) {
          // Una sola compra en la carpeta y sus facturas suman el total: una transacción por factura.
          partes = xmls.map((fx) => ({ fac: fx, importe: fx.c.total, subtotal: fx.c.subtotal, iva: fx.c.iva, ret_isr: fx.c.ret_isr || null, ret_iva: fx.c.ret_iva || null }));
        } else if (refs.length > 1 && porRef.every(Boolean) && new Set(porRef.map((x) => x.x.id)).size === refs.length) {
          // Una recepción con varias facturas: una transacción por factura (como se capturan).
          partes = porRef.map((fx) => ({ fac: fx, importe: fx.c.total, subtotal: fx.c.subtotal, iva: fx.c.iva, ret_isr: fx.c.ret_isr || null, ret_iva: fx.c.ret_iva || null }));
          const suma = r2c(partes.reduce((s, p) => s + p.importe, 0));
          if (Math.abs(suma - (datos.total || 0)) >= 1) partes.forEach((p) => { p.aviso = `Las ${refs.length} facturas suman ${fmt$(suma)} y la compra ${fmt$(datos.total)}.`; });
        } else {
          const fac = (refs.length === 1 ? casaRef(refs[0]) : null)
            || xmls.find(({ c }) => Math.abs(c.total - (datos.total || 0)) < 1)
            || (comprasAqui === 1 && xmls.length === 1 ? xmls[0] : null);
          partes = [{ fac, importe: datos.total, subtotal: datos.subtotal, iva: datos.iva, ret_isr: datos.ret_isr || null, ret_iva: datos.ret_iva || null }];
          if (refs.length > 1) partes[0].aviso = `La compra trae ${refs.length} facturas (${refs.join(", ")}) y no encontré el XML de todas: va como una sola transacción.`;
          else if (!fac) partes[0].aviso = xmls.length ? "Hay XML en la carpeta, pero no supe cuál es la factura de esta compra." : "No encontré el XML de la factura.";
          else if (datos.total && Math.abs(fac.c.total - datos.total) >= 1) partes[0].aviso = `La factura ${fac.c.folio || ""} es por ${fmt$(fac.c.total)} y la compra por ${fmt$(datos.total)}.`;
        }

        // Proveedor: SAE de la compra; si no, RFC (compra o factura); si no, SAE de la carpeta.
        const rfc = rfcN(datos.rfc || partes[0].fac?.c.rfc);
        const saeCarpeta = (sinFechaProv(e.proveedor.nombre).match(/(\d{1,6})/) || [])[1];
        const prov = (datos.sae && provsU.find((p) => saeDe(p) === datos.sae))
          || (rfc && provsU.find((p) => rfcN(p.rfc) === rfc))
          || (saeCarpeta && provsU.find((p) => saeDe(p) === String(Number(saeCarpeta))))
          || null;
        const zonasReg = l.region ? zonas.filter((zz) => normTxt(zz.grupo) === normTxt(l.region)) : [];
        const zona = zonasReg.find((zz) => normTxt(zz.nombre) === normTxt(l.region)) || (zonasReg.length === 1 ? zonasReg[0] : null);
        const proyecto = datos.centro_costo ? proyectos.find((pp) => String(pp.centro_costo || "").toUpperCase() === datos.centro_costo) : null;
        const nomSub = String(f.sub?.nombre || "").trim();
        const esConcepto = !!f.sub && !RE_AUX.test(nomSub) && !/^SOPORTE\b/i.test(nomSub) && !/^[A-Z]{1,3}\d{4,}$/i.test(nomSub);
        const moneda = datos.moneda === "USD" ? "USD" : "MXP";

        partes.forEach((p, k) => {
          const fila = { ...filaBase, clave: partes.length > 1 ? `${f.id}¦${k}` : f.id, datos, prov, factura: p.fac?.c || null,
            parte: partes.length > 1 ? `${k + 1} de ${partes.length}` : "", avisos: [], adjuntos: [...adjBase] };
          if (p.fac) { fila.adjuntos.push({ cat: "xml", f: p.fac.x }); const pf = pdfDe(p.fac); if (pf) fila.adjuntos.push({ cat: "factura", f: pf }); }
          if (p.aviso) fila.avisos.push(p.aviso);
          if (datos.tipo_doc === "orden") fila.avisos.push("Es una orden de compra (PO) sin su recepción (PQ) en el día: ¿anticipo? Revisa antes de crearla.");
          if (!prov) fila.avisos.push(`El proveedor ${datos.sae ? `SAE ${datos.sae} ` : ""}${datos.proveedor_nombre ? `"${datos.proveedor_nombre}" ` : ""}no está en el catálogo de ${unidad}.`);
          if (!zona) fila.avisos.push(l.region ? `La región "${l.region}" tiene varias zonas: elígela después.` : "Sin zona.");
          if (datos.centro_costo && !proyecto) fila.avisos.push(`El centro de costo ${datos.centro_costo} no está en los proyectos de ${unidad}.`);
          const folioFac = p.fac?.c.folio || (partes.length === 1 ? datos.referencia : refs[k]) || "";
          fila.seed = {
            unidad_detectada: unidad, dia: fecha,
            proveedor_id: prov?.id || "", proveedor: prov?.nombre || datos.proveedor_nombre || "",
            concepto_detallado: esConcepto ? f.sub.nombre : (datos.concepto || ""),
            importe: p.importe ?? "", subtotal: p.subtotal ?? null, iva: p.iva ?? null, ret_isr: p.ret_isr || null, ret_iva: p.ret_iva || null,
            moneda, folio_compra_sae: folioCompra, folio_factura: folioFac,
            banco_importado: datos.banco || null, clabe_importada: datos.clabe || datos.cuenta_bancaria || null,
            zona: zona?.nombre || "", proyecto: proyecto?.nombre || "",
            ...(p.fac?.c.metodo ? { metodo_pago: p.fac.c.metodo } : {}),
            ...(p.fac?.c.forma ? { forma_pago: p.fac.c.forma } : {}),
          };
          // ¿Ya está en la app? Por folio de compra (y, si la compra se parte, por su factura).
          const yaFac = previas.find((t) => folioFac && baseNombre(t.folio_factura) && baseNombre(t.folio_factura) === baseNombre(folioFac));
          if (yaFac || (previas.length && partes.length === 1)) { fila.estado = "existe"; fila.existente = yaFac || previas[0]; out.push(fila); return; }
          if (previas.length) fila.avisos.push(`La compra ya tiene ${previas.length} transacción(es) con otras facturas: ${previas.map((t) => t.folio_factura || t.folio_transaccion).join(", ")}.`);
          const dup = prov && txU.find((t) => t.proveedor_id === prov.id && Math.abs((Number(t.importe) || 0) - (Number(p.importe) || 0)) < 0.01
            && t.dia && t.dia >= sumarDias(fecha, -20) && t.dia <= sumarDias(fecha, 20)
            && !(t.folio_compra_sae && normFolio(t.folio_compra_sae) !== folioN));
          if (dup) { fila.duplicado = dup; fila.avisos.push(`Posible duplicado: ${dup.folio_transaccion || "(borrador)"} · ${fmtMonto(dup)} · ${dup.dia}.`); }
          fila.estado = !p.importe ? "error" : prov && !dup && datos.tipo_doc !== "orden" && !previas.length ? "lista" : "revisar";
          out.push(fila);
        });
      }
      // Cuenta bancaria: por CLABE o por número de cuenta; si el proveedor tiene una sola, esa.
      const idsProv = [...new Set(out.filter((x) => x.prov && x.seed).map((x) => x.prov.id))];
      if (idsProv.length) {
        const { data: cuentas } = await supabase.from("proveedor_cuentas").select("id, proveedor_id, clabe, numero_cuenta").in("proveedor_id", idsProv);
        const dig = (s) => String(s || "").replace(/\D/g, "");
        out.forEach((x) => {
          if (!x.seed || !x.prov || x.estado === "existe") return;
          const delProv = (cuentas || []).filter((c) => c.proveedor_id === x.prov.id);
          const cta = dig(x.datos.cuenta_bancaria).replace(/^0+/, "");
          const c = (x.datos.clabe && delProv.find((cc) => dig(cc.clabe) === x.datos.clabe))
            || (cta.length >= 6 && delProv.find((cc) => dig(cc.numero_cuenta).replace(/^0+/, "") === cta || dig(cc.clabe).includes(cta)))
            || (delProv.length === 1 ? delProv[0] : null);
          x.seed.cuenta_id = c?.id || "";
          if (!c && (x.datos.clabe || cta)) x.avisos.push(`La cuenta ${x.datos.clabe || x.datos.cuenta_bancaria} (${x.datos.banco || "banco"}) no está registrada para el proveedor.`);
        });
      }
      sinCompra.forEach(({ e, archivos }) => out.push({ clave: e.proveedor.id, e, carpetaNombre: e.proveedor.nombre, region: e.region || "", estado: "sin_compra",
        avisos: [archivos.length ? `Ninguno de sus ${archivos.length} archivo(s) es una compra (PDF que empieza con P, sin contar las PO).` : "Carpeta vacía."], adjuntos: [] }));
      if (!vivo.current) return;
      setFilas(out);
      setMarcadas(new Set(out.filter((x) => x.estado === "lista").map((x) => x.clave)));
    } catch (e) { setError(e.message || String(e)); }
    setAvance("");
  };

  const crear = async () => {
    const lista = (filas || []).filter((x) => marcadas.has(x.clave) && elegible(x));
    if (!lista.length) return;
    setCreando(true); setError("");
    try {
      const res = await onCrearVarias(lista.map((x) => ({ clave: x.clave, seed: x.seed, carpetaId: x.f?.sub?.id || x.e.proveedor.id, adjuntos: x.adjuntos })),
        (n, total) => setAvance(`Creando ${n} de ${total}…`));
      setResultado(res);
      const ok = new Set(res.filter((r) => r.ok).map((r) => r.clave));
      setFilas((fs) => fs.map((x) => (ok.has(x.clave) ? { ...x, estado: "creada", creada: res.find((r) => r.clave === x.clave) } : x)));
      setMarcadas(new Set());
    } catch (e) { setError(e.message || String(e)); }
    setAvance(""); setCreando(false);
  };

  const ESTADOS = {
    lista: { t: "Lista", c: T.green }, revisar: { t: "Revisar", c: T.amberDim }, existe: { t: "Ya existe", c: T.textFaint },
    error: { t: "No se pudo leer", c: T.red }, sin_compra: { t: "Sin compra", c: T.textFaint }, creada: { t: "Creada", c: T.accent },
  };
  const elegible = (x) => x.seed && (x.estado === "lista" || x.estado === "revisar");
  const conSeed = (filas || []).filter(elegible);
  const nMarc = conSeed.filter((x) => marcadas.has(x.clave)).length;
  const alternar = (k) => setMarcadas((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const cuenta = (e) => (filas || []).filter((x) => x.estado === e).length;
  const th = { textAlign: "left", padding: "6px 8px", fontSize: 11, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: `1px solid ${T.border}`, position: "sticky", top: 0, background: T.panel };
  const td = { padding: "6px 8px", verticalAlign: "top", borderBottom: `1px solid ${T.borderSoft}` };

  return (
    <div onClick={creando ? undefined : alCerrar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 12, width: "min(1280px, 100%)", maxHeight: "92vh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>📥 Crear transacciones desde las carpetas del día · {unidad}</div>
          <div style={{ fontSize: 12.5, color: T.textDim, marginTop: 4, lineHeight: 1.5 }}>
            En cada carpeta de proveedor del día se lee la compra de Aspel (PDF que empieza con P) y su factura (XML). Se crean como
            <b> borradores</b> ligados a su carpeta, con la compra y la factura registradas como adjuntos. La partida se completa después en “Completar borradores”.
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5 }}>Día de pago</span>
            <TextInput type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ width: 150 }} />
            <Button onClick={escanear} disabled={!!avance || creando || !fecha}>{filas ? "Volver a escanear" : "Escanear carpetas del día"}</Button>
            {avance && <span style={{ fontSize: 12, color: T.textDim }}>{avance}</span>}
            {filas && !avance && (
              <span style={{ fontSize: 12, color: T.textDim }}>
                {cuenta("lista")} listas · {cuenta("revisar")} por revisar · {cuenta("existe")} ya existen · {cuenta("error")} sin leer · {cuenta("sin_compra")} carpetas sin compra
                {cuenta("creada") ? ` · ${cuenta("creada")} creadas` : ""}
              </span>
            )}
          </div>
          {error && <div style={{ fontSize: 13, color: T.red, marginTop: 8 }}>{error}</div>}
        </div>
        <div style={{ overflow: "auto", flex: 1 }}>
          {filas && (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead><tr>
                <th style={{ ...th, width: 28 }}>
                  <input type="checkbox" disabled={!conSeed.length} checked={conSeed.length > 0 && nMarc === conSeed.length}
                    onChange={() => setMarcadas(nMarc === conSeed.length ? new Set() : new Set(conSeed.map((x) => x.clave)))} />
                </th>
                <th style={th}>Estado</th><th style={th}>Carpeta / compra</th><th style={th}>Proveedor</th><th style={th}>Concepto</th>
                <th style={{ ...th, textAlign: "right" }}>Importe</th><th style={th}>Zona · Proyecto</th><th style={th}>Factura</th><th style={th}>Avisos</th>
              </tr></thead>
              <tbody>
                {filas.map((x) => (
                  <tr key={x.clave} style={{ opacity: x.estado === "existe" || x.estado === "sin_compra" ? 0.6 : 1 }}>
                    <td style={td}>{elegible(x) && <input type="checkbox" checked={marcadas.has(x.clave)} onChange={() => alternar(x.clave)} />}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", fontWeight: 600, color: ESTADOS[x.estado]?.c }}>
                      {ESTADOS[x.estado]?.t}
                      {x.estado === "existe" && <div style={{ fontWeight: 400, fontSize: 11.5 }}>{x.existente.folio_transaccion || "(borrador)"}</div>}
                      {x.estado === "creada" && <div style={{ fontWeight: 400, fontSize: 11.5 }}>borrador</div>}
                    </td>
                    <td style={td}>
                      <div style={{ fontSize: 11.5, color: T.textDim }}>{[x.region, x.carpetaNombre].filter(Boolean).join(" › ")}</div>
                      {x.f && <a href={x.f.url} target="_blank" rel="noreferrer" style={{ color: T.accent }}>{x.f.sub ? `${x.f.sub.nombre} › ` : ""}{x.f.nombre}</a>}
                      {x.seed?.folio_compra_sae && <div style={{ fontSize: 11.5, color: T.textFaint }}>Compra SAE {x.seed.folio_compra_sae}{x.parte ? ` · factura ${x.parte}` : ""}{x.adjuntos.length > 1 && x.datos.orden_compra && x.datos.tipo_doc !== "orden" ? ` · OC ${x.datos.orden_compra}` : ""}</div>}
                    </td>
                    <td style={td}>{x.seed ? (x.prov ? x.prov.nombre : <span style={{ color: T.amberDim }}>{x.seed.proveedor || "—"} (no está en catálogo)</span>) : ""}</td>
                    <td style={{ ...td, maxWidth: 260 }}>{x.seed?.concepto_detallado || ""}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap", fontFamily: T.fontMono }}>{x.seed ? fmtMonto(x.seed) : ""}</td>
                    <td style={td}>{x.seed ? [x.seed.zona || "—", x.seed.proyecto || "—"].join(" · ") : ""}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{x.factura ? <>{x.factura.folio || "XML"}{x.adjuntos.some((a) => a.cat === "factura") ? " · PDF" : ""}</> : x.seed ? <span style={{ color: T.textFaint }}>—</span> : ""}</td>
                    <td style={{ ...td, fontSize: 11.5, color: T.amberDim, maxWidth: 300 }}>{x.avisos.map((a) => <div key={a}>⚠ {a}</div>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!filas && !avance && !error && <div style={{ padding: 18, fontSize: 13, color: T.textFaint }}>Elige el día y escanea. No se crea nada hasta que lo confirmes.</div>}
        </div>
        <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center" }}>
          {resultado && (
            <span style={{ flex: 1, fontSize: 12.5, color: resultado.some((r) => !r.ok) ? T.red : T.green }}>
              {resultado.filter((r) => r.ok).length} creada(s) como borrador.
              {resultado.filter((r) => !r.ok).map((r) => <div key={r.clave}>✕ {r.error}</div>)}
              {resultado.filter((r) => r.aviso).map((r) => <div key={r.clave + "a"} style={{ color: T.amberDim }}>⚠ {r.aviso}</div>)}
            </span>
          )}
          <Button variant="ghost" onClick={alCerrar} disabled={creando}>Cerrar</Button>
          {filas && <Button onClick={crear} disabled={!nMarc || creando || !!avance}>{creando ? "Creando…" : `Crear ${nMarc} borrador(es)`}</Button>}
        </div>
      </div>
    </div>
  );
}

/* ======================================================================
   v3.81.0 — Reconocer los archivos de la carpeta ligada.
   Al ligar una carpeta a mano, la app clasifica los archivos que ya están
   en ella y los registra como adjuntos de la transacción SIN copiarlos
   (vinculado_drive). Lo seguro se registra solo; lo dudoso se pregunta.
   ====================================================================== */
const CATS_RECONOCER = [
  { value: "factura", label: "Factura PDF" }, { value: "xml", label: "Factura XML" },
  { value: "cotizacion", label: "Cotización" }, { value: "comprobante", label: "Comprobante de pago" },
  { value: "rep", label: "Complemento de pago (REP)" }, { value: "soporte", label: "Soporte" },
];
const sinAc = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
/* Clasifica un archivo por su contenido (texto del PDF o XML) y, si no alcanza, por su nombre.
   `texto` es opcional: el que ya se haya leído. Devuelve { cat, motivo, texto }. */
export async function clasificarArchivo(archivo, permitidas = CATS_RECONOCER.map((c) => c.value)) {
  const ok = (cat, motivo, texto = "") => (permitidas.includes(cat) ? { cat, motivo, texto } : { cat: null, motivo: "", texto });
  const nombre = String(archivo.name || "");
  const ext = (nombre.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
  let texto = "";
  try {
    if (ext === "xml" || /xml/.test(archivo.type || "")) {
      texto = (await archivo.slice(0, 300000).text()) || "";
      if (/<(cfdi:)?Comprobante\b/i.test(texto)) {
        const tipo = (texto.match(/TipoDeComprobante\s*=\s*"([A-Z])"/i) || [])[1]?.toUpperCase();
        if (tipo === "P" || /pago20:Pagos|pago10:Pagos/i.test(texto)) return ok("rep", "XML de complemento de pago", texto);
        return ok("xml", "XML de CFDI", texto);
      }
    } else if (ext === "pdf" || /pdf/.test(archivo.type || "")) {
      try {
        const lib = await pdfjs();
        const doc = await lib.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), verbosity: 0 }).promise;
        for (let n = 1; n <= Math.min(2, doc.numPages); n++) {
          const c = await (await doc.getPage(n)).getTextContent();
          texto += " " + c.items.map((i) => i.str).join(" ");
        }
      } catch { /* PDF escaneado o ilegible */ }
      const t = sinAc(texto).toUpperCase().replace(/\s+/g, " ");
      if (t.length > 40) {
        if (/COMPLEMENTO (DE|PARA) (RECEPCION DE )?PAGOS?|RECEPCION DE PAGOS|CFDI DE PAGO|TIPO DE COMPROBANTE:? ?P\b/.test(t)) return ok("rep", "complemento de pago", texto);
        if (/DETALLE DE PAGO|DETALLE DE OPERACION|SU TRANSFERENCIA HA SIDO|CLAVE DE RASTREO|BANCANET|COMPROBANTE DE (PAGO|TRANSFERENCIA|OPERACION)|NUMERO DE AUTORIZACION|PAGO DE CONTRIBUCIONES/.test(t))
          return ok("comprobante", "comprobante bancario", texto);
        if (/FOLIO FISCAL|COMPROBANTE FISCAL DIGITAL|SELLO DIGITAL DEL (CFDI|SAT)|CADENA ORIGINAL/.test(t)) return ok("factura", "factura (CFDI)", texto);
        if (/COTIZACION|PRESUPUESTO|PROPUESTA ECONOMICA/.test(t)) return ok("cotizacion", "cotización", texto);
        if (/EMISION DE COMPRAS|SOLICITUD DE PAGO A PROVEEDORES|ORDEN DE COMPRA/.test(t)) return ok("soporte", "documento interno (compra / solicitud)", texto);
      }
    }
  } catch { /* sigue por el nombre */ }
  const n = sinAc(nombre).toUpperCase();
  if (/\bREP\b|COMPLEMENTO/.test(n)) return ok("rep", "por el nombre del archivo", texto);
  if (/^CP[ _-]|COMPROBANTE|TRANSFER|SPEI/.test(n)) return ok("comprobante", "por el nombre del archivo", texto);
  if (/COTIZ/.test(n)) return ok("cotizacion", "por el nombre del archivo", texto);
  if (/FACTURA|^FA[ _-]/.test(n) && ext === "pdf") return ok("factura", "por el nombre del archivo", texto);
  if (ext === "xml") return ok("xml", "por la extensión", texto);
  return { cat: null, motivo: "", texto };
}

/* Llaves con las que se reconoce a qué transacción pertenece un archivo cuando la carpeta
   guarda varias: folio de compra SAE, folio de factura, UUID (si lo hay) e importe. */
const normLlave = (x) => String(x || "").toUpperCase().replace(/\.(PDF|XML)$/i, "").replace(/O/g, "0").replace(/[^A-Z0-9]/g, "");
const llavesDe = (t) => [t.folio_compra_sae, t.folio_factura].map(normLlave).filter((k) => k.length >= 3);
function coincideCon(t, nombre, texto) {
  const hay = normLlave(nombre) + " " + normLlave(String(texto || "").slice(0, 20000));
  const porFolio = llavesDe(t).some((k) => hay.includes(k));
  const total = (String(texto || "").match(/\bTotal\s*=\s*"([\d.]+)"/) || [])[1];
  const porImporte = total && Math.abs(Number(total) - (Number(t.importe) || 0)) < 0.01;
  return porFolio || !!porImporte;
}
const b64aBytes2 = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

export function ReconocerArchivosModal({ unidad, tx, alCerrar, alTerminar }) {
  const [estado, setEstado] = useState("Leyendo la carpeta…");
  const [filas, setFilas] = useState(null);       // [{ f, cat, motivo, pertenece, marcado, hecho }]
  const [registrados, setRegistrados] = useState([]);
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState(false);

  const registrar = async (lista) => {
    const hechos = [];
    for (const x of lista) {
      const { error: e } = await supabase.from("adjuntos").insert({
        id: crypto.randomUUID(), entidad: "transaccion", entidad_id: tx.id, categoria: x.cat, nombre: x.f.nombre, mime: x.f.mime || null,
        tamano: x.f.tamano || null, drive_file_id: x.f.id, drive_link: x.f.url || null, estado: "en_drive",
        vinculado_drive: true, verificado_en: new Date().toISOString(),
      });
      if (e) throw new Error(`${x.f.nombre}: ${e.message}`);
      hechos.push(x);
    }
    return hechos;
  };

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const { data: liga } = await supabase.from("drive_prog_carpetas").select("carpeta_id").eq("transaccion_id", tx.id).maybeSingle();
        if (!liga) throw new Error("La transacción no tiene carpeta ligada.");
        const [lista, otrasLigas] = await Promise.all([
          invocarDrive({ accion: "listar", unidad, carpeta: liga.carpeta_id }),
          supabase.from("drive_prog_carpetas").select("transaccion_id").eq("carpeta_id", liga.carpeta_id).neq("transaccion_id", tx.id),
        ]);
        const otrasIds = (otrasLigas.data || []).map((x) => x.transaccion_id);
        const { data: otras } = otrasIds.length
          ? await supabase.from("transacciones").select("id, folio_transaccion, folio_compra_sae, folio_factura, importe").in("id", otrasIds)
          : { data: [] };
        const archivos = (lista.items || []).filter((x) => !x.carpeta);
        const ids = archivos.map((x) => x.id);
        // Lo que ya está registrado (en esta u otra transacción) o es copia que hizo la app.
        const [ya1, ya2] = ids.length ? await Promise.all([
          supabase.from("adjuntos").select("drive_file_id").in("drive_file_id", ids).neq("estado", "por_borrar"),
          supabase.from("drive_prog_archivos").select("drive_file_id").in("drive_file_id", ids),
        ]) : [{ data: [] }, { data: [] }];
        const ya = new Set([...(ya1.data || []), ...(ya2.data || [])].map((x) => x.drive_file_id));
        const nuevos = archivos.filter((x) => !ya.has(x.id));
        const res = [];
        let sinPermiso = false;
        for (const [i, f] of nuevos.entries()) {
          if (!vivo) return;
          setEstado(`Reconociendo ${i + 1} de ${nuevos.length}: ${f.nombre}`);
          let file = new File([], f.nombre, { type: f.mime || "" });
          if (/\.(pdf|xml)$/i.test(f.nombre) && (f.tamano || 0) <= 8 * 1048576 && !sinPermiso) {
            try {
              const d = await invocarDrive({ accion: "descargar", unidad, archivo: f.id });
              file = new File([b64aBytes2(d.base64)], f.nombre, { type: d.mime || f.mime || "" });
            } catch (e) { if (/permiso/i.test(e.message || "")) sinPermiso = true; }
          }
          const c = await clasificarArchivo(file);
          const deEsta = coincideCon(tx, f.nombre, c.texto);
          const deOtra = (otras || []).find((o) => coincideCon(o, f.nombre, c.texto));
          const pertenece = !otrasIds.length ? "esta" : deEsta ? "esta" : deOtra ? "otra" : "duda";
          res.push({ f, cat: c.cat || "", motivo: c.motivo, pertenece, otraFolio: deOtra?.folio_transaccion || "", marcado: pertenece === "esta" });
        }
        // Lo seguro (tipo reconocido y sin duda de a quién pertenece) se registra solo.
        const seguros = res.filter((x) => x.cat && x.pertenece === "esta");
        const hechos = seguros.length ? await registrar(seguros) : [];
        if (!vivo) return;
        setRegistrados(hechos);
        setFilas(res.filter((x) => !hechos.includes(x)));
        setEstado(sinPermiso ? "Sin permiso de lectura de Drive: algunos se clasificaron solo por su nombre." : "");
        if (hechos.length) alTerminar?.();
      } catch (e) { if (vivo) { setError(e.message || String(e)); setEstado(""); } }
    })();
    return () => { vivo = false; };
  }, [tx.id]);

  const pendientes = (filas || []).filter((x) => x.pertenece !== "otra");
  const deOtras = (filas || []).filter((x) => x.pertenece === "otra");
  const listos = pendientes.filter((x) => x.marcado && x.cat);
  const confirmar = async () => {
    setTrabajando(true); setError("");
    try {
      const hechos = await registrar(listos);
      setRegistrados((r) => [...r, ...hechos]);
      setFilas((fs) => fs.filter((x) => !hechos.includes(x)));
      alTerminar?.();
    } catch (e) { setError(e.message || String(e)); }
    setTrabajando(false);
  };
  const cambiar = (x, cambios) => setFilas((fs) => fs.map((y) => (y === x ? { ...y, ...cambios } : y)));
  const etiqueta = (v) => CATS_RECONOCER.find((c) => c.value === v)?.label || v;

  return (
    <div onClick={alCerrar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 12, width: "min(780px, 100%)", maxHeight: "86vh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>🔎 Archivos de la carpeta · {tx.folio_transaccion || "transacción"}</div>
          <div style={{ fontSize: 12.5, color: T.textDim, marginTop: 4 }}>
            Se registran como adjuntos de la transacción sin copiarlos: siguen en la carpeta, y quitarlos de la transacción no los borra de Drive.
          </div>
        </div>
        <div style={{ overflowY: "auto", padding: "12px 18px", flex: 1, fontSize: 13 }}>
          {estado && <div style={{ color: T.textDim, marginBottom: 8 }}>{estado}</div>}
          {error && <div style={{ color: T.red, marginBottom: 8 }}>{error}</div>}
          {registrados.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600, color: T.green, marginBottom: 4 }}>Registrados ({registrados.length})</div>
              {registrados.map((x) => (
                <div key={x.f.id} style={{ padding: "2px 0" }}>✓ {x.f.nombre} → <b>{etiqueta(x.cat)}</b> <span style={{ color: T.textFaint }}>({x.motivo || "elegido"})</span></div>
              ))}
            </div>
          )}
          {filas && !pendientes.length && !deOtras.length && !registrados.length && !error && (
            <div style={{ color: T.textFaint }}>No hay archivos nuevos en la carpeta: todo lo que tiene ya está registrado.</div>
          )}
          {pendientes.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600, color: T.amberDim, marginBottom: 4 }}>Por confirmar ({pendientes.length})</div>
              <div style={{ fontSize: 12, color: T.textFaint, marginBottom: 6 }}>
                Marca los que son de esta transacción y elige su tipo. {pendientes.some((x) => x.pertenece === "duda") && "La carpeta guarda otras transacciones y no pude saber de cuál son estos."}
              </div>
              {pendientes.map((x) => (
                <div key={x.f.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "5px 0", borderBottom: `1px solid ${T.borderSoft}` }}>
                  <input type="checkbox" checked={!!x.marcado} onChange={(e) => cambiar(x, { marcado: e.target.checked })} />
                  <span style={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}>{x.f.nombre}
                    {x.pertenece === "duda" && <span style={{ fontSize: 11, color: T.amberDim }}> · ¿de esta transacción?</span>}
                  </span>
                  <Select value={x.cat} onChange={(e) => cambiar(x, { cat: e.target.value, marcado: true })} style={{ width: 200, fontSize: 12 }}>
                    <option value="">— Elige el tipo —</option>
                    {CATS_RECONOCER.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </Select>
                  {x.f.url && <a href={x.f.url} target="_blank" rel="noreferrer" style={{ color: T.accent }}>↗</a>}
                </div>
              ))}
            </div>
          )}
          {deOtras.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, color: T.textFaint, marginBottom: 4 }}>De otras transacciones de la carpeta ({deOtras.length})</div>
              {deOtras.map((x) => (
                <div key={x.f.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "3px 0", color: T.textFaint }}>
                  <span style={{ flex: 1 }}>{x.f.nombre}</span><span>{x.otraFolio}</span>
                  <button type="button" onClick={() => cambiar(x, { pertenece: "duda", marcado: true })}
                    style={{ border: "none", background: "transparent", color: T.accent, cursor: "pointer", fontSize: 12 }}>es de esta</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <Button variant="ghost" onClick={alCerrar}>{filas ? "Cerrar" : "Cancelar"}</Button>
          {pendientes.length > 0 && <Button onClick={confirmar} disabled={trabajando || !listos.length}>{trabajando ? "Registrando…" : `Registrar ${listos.length || ""}`}</Button>}
        </div>
      </div>
    </div>
  );
}

/* v3.66.0 — Ligar a mano una carpeta del explorador con una transacción.
   Propone primero las del mismo día (DDMMAA de la ruta) y proveedor (número SAE). */
function LigarCarpetaModal({ unidad, carpeta, ruta, transacciones, proveedores, alCerrar, alLigar }) {
  /* v3.69.0: búsqueda más fácil. Filtros por lo que dice la ruta (proveedor, día, región),
     sección "Más probables", buscador por palabras (folio, concepto, proveedor, importe) y
     ocultar las que ya tienen carpeta. */
  const [texto, setTexto] = useState("");
  const [ligadas, setLigadas] = useState(null);
  const [zonas, setZonas] = useState([]);
  const [elegida, setElegida] = useState("");
  const [copiar, setCopiar] = useState(true);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    supabase.from("drive_prog_carpetas").select("transaccion_id, carpeta_id, ruta").eq("unidad", unidad)
      .then(({ data }) => setLigadas(data || []));
    supabase.from("zonas").select("nombre, grupo").eq("unidad", unidad).then(({ data }) => setZonas(data || []));
  }, [unidad]);

  const nombres = [...ruta.map((x) => x.nombre), carpeta.nombre];
  const fecha = nombres.map(fechaDeCarpeta).find((f) => f && Number(f.slice(5, 7)) >= 1 && Number(f.slice(5, 7)) <= 12) || "";
  const iProv = nombres.findIndex(esProvNombre);
  const provCarpeta = iProv >= 0 ? nombres[iProv] : "";
  const mSae = sinFechaProv(provCarpeta).match(/(\d{1,6})\s*[-\s]\s*(.*)$/);
  const sae = mSae ? String(Number(mSae[1])) : "";
  const provTxt = mSae ? mSae[2].replace(/[()]/g, " ").trim() : "";
  const region = iProv > 0 && !/\d{6}/.test(nombres[iProv - 1]) ? nombres[iProv - 1] : "";
  const grupoDe = new Map(zonas.map((z) => [normTxt(z.nombre), normTxt(z.grupo)]));
  const provPorId = new Map(proveedores.map((p) => [p.id, p]));
  const yaDe = new Map((ligadas || []).map((l) => [l.transaccion_id, l]));
  const yaAqui = (ligadas || []).filter((l) => l.carpeta_id === carpeta.id);
  const folioDe = new Map(transacciones.map((t) => [t.id, t.folio_transaccion || "(borrador)"]));

  const [fProv, setFProv] = useState(true);
  const [fDia, setFDia] = useState(true);
  const [fSinCarpeta, setFSinCarpeta] = useState(true);
  const usaProv = fProv && !!(sae || provTxt);
  const usaDia = fDia && !!fecha;

  const palabras = normTxt(texto).split(" ").filter(Boolean);
  const base = transacciones
    .filter((t) => t.unidad_detectada === unidad && !t.cancelada_en)
    .map((t) => {
      const p = provPorId.get(t.proveedor_id);
      const saeTx = p?.id_sae ? String(Number(String(p.id_sae).replace(/\D/g, "")) || "") : "";
      const mismoProv = (!!sae && saeTx === sae) || (!!provTxt && parecido(provTxt, p?.nombre || t.proveedor) >= 0.6);
      const mismoDia = !!fecha && t.dia === fecha;
      const mismaRegion = !!region && grupoDe.get(normTxt(t.zona)) === normTxt(region);
      const parConcepto = parecido(carpeta.nombre, t.concepto_detallado);
      const score = (mismoProv ? 3 : 0) + (mismoDia ? 2 : 0) + (mismaRegion ? 1 : 0) + parConcepto;
      const imp = Number(t.importe) || 0;
      const hay = normTxt(`${t.folio_transaccion} ${t.concepto_detallado} ${p?.nombre || t.proveedor} ${t.dia} ${t.folio_compra_sae || ""} ${t.folio_factura || ""} ${imp.toFixed(2)} ${Math.round(imp)}`);
      return { t, p, mismoProv, mismoDia, mismaRegion, score, hay, ya: yaDe.get(t.id) };
    });
  const filtradas = base
    .filter((x) => palabras.every((w) => x.hay.includes(w) || x.hay.replace(/ /g, "").includes(w)))
    .filter((x) => !usaProv || x.mismoProv)
    .filter((x) => !usaDia || x.mismoDia)
    .filter((x) => !(x.ya && x.ya.carpeta_id === carpeta.id))
    .filter((x) => !fSinCarpeta || !x.ya)
    .sort((a, b) => b.score - a.score || String(b.t.dia || "").localeCompare(String(a.t.dia || "")));
  const probables = filtradas.filter((x) => x.mismoProv && x.mismoDia);
  const otras = filtradas.filter((x) => !(x.mismoProv && x.mismoDia)).slice(0, 80);
  useEffect(() => {
    if (!elegida && probables.length === 1 && !probables[0].ya) setElegida(probables[0].t.id);
  }, [probables.length, probables[0]?.t.id]);

  const ligar = async () => {
    if (!elegida) return;
    setTrabajando(true); setError("");
    try {
      const r = await invocarDrive({ accion: "ligar", transaccion_id: elegida, carpeta: carpeta.id, copiar });
      const tx = base.find((x) => x.t.id === elegida)?.t || { id: elegida };
      alLigar?.(r?.folio_compra_puesto ? { ...tx, folio_compra_sae: r.folio_compra_puesto } : tx);
    } catch (e) { setError(e.message || String(e)); setTrabajando(false); }
  };
  const elegidaTx = base.find((x) => x.t.id === elegida)?.t;
  const cambia = elegida && yaDe.get(elegida);

  const chip = (activo, set, texto, deshab) => (
    <button type="button" disabled={deshab} onClick={() => set((v) => !v)}
      style={{ fontSize: 12.5, padding: "4px 11px", borderRadius: 14, cursor: deshab ? "default" : "pointer", opacity: deshab ? 0.45 : 1,
               border: `1px solid ${activo && !deshab ? T.accent : T.border}`, background: activo && !deshab ? `${T.accent}1f` : "transparent",
               color: activo && !deshab ? T.accent : T.textDim, fontWeight: activo && !deshab ? 600 : 400 }}>
      {activo && !deshab ? "✓ " : ""}{texto}
    </button>
  );
  const razon = (ok, txt) => ok && (
    <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 10, background: `${T.green}22`, color: T.green, whiteSpace: "nowrap" }}>{txt}</span>
  );
  const fila = ({ t, p, mismoProv, mismoDia, mismaRegion, ya }) => {
    const sel = elegida === t.id;
    return (
      <label key={t.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "9px 10px", borderRadius: 8, cursor: "pointer",
               borderBottom: `1px solid ${T.borderSoft}`, background: sel ? `${T.accent}1f` : "transparent" }}>
        <input type="radio" name="tx-ligar" checked={sel} onChange={() => setElegida(t.id)} style={{ marginTop: 4 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
            <div style={{ fontSize: 14, flex: 1, minWidth: 0 }}>
              <b>{t.folio_transaccion || "(borrador)"}</b> · {t.concepto_detallado || "sin concepto"}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap" }}>{fmtMonto(t)}</div>
          </div>
          <div style={{ fontSize: 12, color: T.textFaint, display: "flex", gap: 6, flexWrap: "wrap", marginTop: 3, alignItems: "center" }}>
            <span>{p?.nombre || t.proveedor || "sin proveedor"}</span>
            <span>· {t.dia || "sin día"}</span>
            {t.zona && <span>· {t.zona}</span>}
            {razon(mismoProv, "mismo proveedor")}
            {razon(mismoDia, "mismo día")}
            {razon(mismaRegion, "misma región")}
            {ya && <span style={{ color: T.amberDim }}>· ya tiene carpeta: {ya.ruta || "otra"}</span>}
          </div>
        </div>
      </label>
    );
  };

  return (
    <div onClick={alCerrar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 12, width: "min(820px, 100%)", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>🔗 Ligar carpeta a una transacción</div>
          <div style={{ fontSize: 12.5, color: T.textDim, marginTop: 4 }}>{nombres.join(" › ")}</div>
          {yaAqui.length > 0 && (
            <div style={{ fontSize: 12.5, color: T.textDim, marginTop: 6 }}>
              Esta carpeta ya guarda {yaAqui.length === 1 ? "la transacción" : `${yaAqui.length} transacciones`}: <b>{yaAqui.map((l) => folioDe.get(l.transaccion_id) || "—").join(", ")}</b>. La que elijas se agrega a ellas.
            </div>
          )}
          <TextInput value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
            placeholder="Buscar: folio, concepto, proveedor o importe (p. ej. 3097, telefonía, DIC26-030)…" style={{ width: "100%", marginTop: 10, fontSize: 14, padding: "8px 10px" }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
            {chip(fProv, setFProv, `Proveedor ${sae ? `SAE ${sae}` : ""}${provTxt ? ` · ${provTxt.slice(0, 24)}` : ""}`.trim(), !(sae || provTxt))}
            {chip(fDia, setFDia, fecha ? `Día ${fecha}` : "Día", !fecha)}
            {chip(fSinCarpeta, setFSinCarpeta, "Sin carpeta")}
            <span style={{ fontSize: 12, color: T.textFaint, marginLeft: "auto" }}>
              {ligadas === null ? "" : `${filtradas.length} transacción(es)`}
            </span>
          </div>
        </div>
        <div style={{ overflowY: "auto", padding: 8, flex: 1 }}>
          {ligadas === null && <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>Cargando…</div>}
          {ligadas !== null && !filtradas.length && (
            <div style={{ fontSize: 13, color: T.textFaint, padding: 10 }}>
              Sin transacciones con esos filtros. Quita alguno de arriba (proveedor, día o sin carpeta) para ver más.
            </div>
          )}
          {ligadas !== null && probables.length > 0 && <>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: T.green, textTransform: "uppercase", letterSpacing: "0.05em", padding: "6px 10px" }}>Más probables</div>
            {probables.map(fila)}
          </>}
          {ligadas !== null && otras.length > 0 && <>
            {probables.length > 0 && <div style={{ fontSize: 11.5, fontWeight: 700, color: T.textFaint, textTransform: "uppercase", letterSpacing: "0.05em", padding: "12px 10px 6px" }}>Otras</div>}
            {otras.map(fila)}
          </>}
        </div>
        <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ fontSize: 12.5, color: T.textDim, display: "flex", gap: 6, alignItems: "center", flex: 1, minWidth: 220 }}>
            <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
            Copiar a la carpeta los archivos de la transacción (factura, XML, soportes…)
          </label>
          {error && <div style={{ fontSize: 12.5, color: T.red, width: "100%" }}>{error}</div>}
          {cambia && <div style={{ fontSize: 12, color: T.amberDim, width: "100%" }}>{elegidaTx?.folio_transaccion} ya estaba ligada a otra carpeta: la liga se moverá a esta (la otra carpeta no se borra).</div>}
          <Button variant="ghost" onClick={alCerrar} disabled={trabajando}>Cancelar</Button>
          <Button onClick={ligar} disabled={!elegida || trabajando}>{trabajando ? "Ligando…" : "Ligar"}</Button>
        </div>
      </div>
    </div>
  );
}

function ArbolDrive({ unidad, transacciones = [], proveedores = [], onCrearTransaccion, onCambioCarpeta }) {
  /* v3.65.0 — Explorador de dos paneles: a la izquierda las carpetas (árbol), a la derecha
     el contenido de la carpeta elegida, con ruta, buscador y zona para soltar archivos. */
  const [nodos, setNodos] = useState({});          // carpeta_id ("raiz" para la raíz) -> { cargando, items, error }
  const [abiertas, setAbiertas] = useState(() => new Set());
  const [raiz, setRaiz] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [ruta, setRuta] = useState([]);            // [{ id, nombre }] desde la raíz (sin incluirla) hasta la carpeta actual
  const [marcado, setMarcado] = useState(null);    // archivo resaltado al llegar desde la búsqueda
  const [ligarCarpeta, setLigarCarpeta] = useState(null); // { carpeta, ruta, recargar }
  const [crearDesde, setCrearDesde] = useState(null);     // { carpeta, ruta, recargar }
  const [reconocerTx, setReconocerTx] = useState(null);   // v3.81.0: transacción cuya carpeta se acaba de ligar
  const actual = ruta.length ? ruta[ruta.length - 1].id : "raiz";
  /* v3.72.0: ancho del panel izquierdo, ajustable arrastrando el separador; se recuerda en este navegador. */
  const marcoRef = useRef(null);
  const [anchoIzq, setAnchoIzq] = useState(() => { try { return Number(localStorage.getItem("drive-explorador-ancho")) || 280; } catch { return 280; } });
  const [redimensionando, setRedimensionando] = useState(false);
  const guardarAncho = (w) => { setAnchoIzq(w); try { localStorage.setItem("drive-explorador-ancho", String(Math.round(w))); } catch { /* */ } };
  const empezarArrastre = (e) => {
    e.preventDefault();
    const marco = marcoRef.current?.getBoundingClientRect();
    if (!marco) return;
    setRedimensionando(true);
    const mover = (ev) => {
      const max = Math.max(200, marco.width - 320);
      setAnchoIzq(Math.min(max, Math.max(180, ev.clientX - marco.left)));
    };
    const soltar = (ev) => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      setRedimensionando(false);
      const max = Math.max(200, marco.width - 320);
      guardarAncho(Math.min(max, Math.max(180, ev.clientX - marco.left)));
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  };
  useEffect(() => { onCambioCarpeta?.(ruta); }, [ruta]);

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
    if (FECHA_ANTES_PROV.test(n)) return "🏢";
    if (/\d{6}/.test(n) && !/^\d{1,5}\s*-?\s*[A-Za-z]/.test(n)) return "📅";
    if (/^\d{1,5}\s*-?\s*\S/.test(n) || /REVISANDO/i.test(n)) return "🏢";
    if (/^(QRO|zona|regi[oó]n|norte|sur|centro|golfo|sureste)/i.test(n)) return "📍";
    return "📁";
  };
  /* v3.71.0: una carpeta puede guardar varias transacciones. */
  const ligadasDe = (it) => it?.ligadas || (it?.ligada ? [it.ligada] : []);
  const etiqueta = (it) => {
    const ls = ligadasDe(it);
    if (!ls.length) return null;
    return (
      <span title={ls.map((l) => `${l.folio || "(borrador)"} · ${l.concepto || ""}`).join("\n")}
        style={{ fontSize: 11, padding: "1px 8px", borderRadius: 10, background: `${T.accent}22`, color: T.accent, fontWeight: 600, whiteSpace: "nowrap" }}>
        {ls.length === 1 ? (ls[0].folio || "ligada") : `${ls.length} transacciones`}
      </span>
    );
  };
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
            {ligadasDe(it).length === 1 && it.ligada?.concepto && <span style={{ color: T.textDim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>{it.ligada.concepto}</span>}
            {ligadasDe(it).length > 1 && <span style={{ color: T.textDim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 360 }}>{ligadasDe(it).map((l) => l.folio || "(borrador)").join(", ")}</span>}
          </div>
          {avisoSubida(it.id)}
        </div>
        {it.carpeta && onCrearTransaccion && (
          <Button variant="ghost" title="Crear una transacción con los datos de la compra de Aspel o la Solicitud de pago que está en esta carpeta"
            onClick={(e) => { e.stopPropagation(); setCrearDesde({ carpeta: { id: it.id, nombre: it.nombre }, ruta, recargar: actual }); }}>{it.ligada ? "➕ Crear otra" : "➕ Crear"}</Button>
        )}
        {it.carpeta && (
          <Button variant="ghost" title={it.ligada ? "Ligar otra transacción a esta carpeta" : "Ligar esta carpeta a una transacción"}
            onClick={(e) => { e.stopPropagation(); setLigarCarpeta({ carpeta: { id: it.id, nombre: it.nombre }, ruta, recargar: actual }); }}>{it.ligada ? "🔗 Ligar otra" : "🔗 Ligar"}</Button>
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
  const itActual = ruta.length ? (nodos[padreActual]?.items || []).find((x) => x.id === actual) : null;
  const ligadasActual = itActual ? (itActual.ligadas || (itActual.ligada ? [itActual.ligada] : [])) : [];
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
        <div ref={marcoRef} style={{ display: "grid", gridTemplateColumns: `${anchoIzq}px 7px minmax(0, 1fr)`, border: `1px solid ${T.border}`, borderRadius: 10, overflow: "hidden", background: T.panel }}>
          {/* Izquierda */}
          <div style={{ padding: 6, maxHeight: "68vh", overflowY: "auto", minWidth: 0 }}>
            <div {...zonaSoltar("raiz")} onClick={() => irA([])}
              style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 32, padding: "0 8px", borderRadius: 6, cursor: "pointer", fontSize: 13.5,
                       fontWeight: 600, background: actual === "raiz" ? `${T.accent}1f` : "transparent", color: actual === "raiz" ? T.accent : T.text }}>
              📁 <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Programaciones {unidad}</span>
            </div>
            {carpetasRaiz.map((it) => ramaIzq(it, []))}
          </div>

          {/* v3.72.0: separador que se arrastra para cambiar el ancho del panel izquierdo (doble clic: ancho normal). */}
          <div onPointerDown={empezarArrastre} onDoubleClick={() => guardarAncho(280)}
            title="Arrastra para cambiar el ancho · doble clic para regresarlo"
            style={{ cursor: "col-resize", display: "flex", justifyContent: "center", touchAction: "none",
                     background: redimensionando ? `${T.accent}22` : "transparent" }}
            onMouseEnter={(e) => { e.currentTarget.firstChild.style.background = T.accent; }}
            onMouseLeave={(e) => { if (!redimensionando) e.currentTarget.firstChild.style.background = T.border; }}>
            <div style={{ width: redimensionando ? 3 : 1, height: "100%", background: redimensionando ? T.accent : T.border }} />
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
                {ligadasActual.length > 0 && (
                  <span title={ligadasActual.map((l) => `${l.folio || "(borrador)"} · ${l.concepto || ""}`).join("\n")}
                    style={{ fontSize: 12, padding: "2px 9px", borderRadius: 10, background: `${T.accent}22`, color: T.accent, fontWeight: 600 }}>
                    {ligadasActual.length === 1 ? `Ligada: ${ligadasActual[0].folio || "transacción"}` : `${ligadasActual.length} transacciones: ${ligadasActual.map((l) => l.folio || "(borrador)").join(", ")}`}
                  </span>
                )}
                {ruta.length > 0 && onCrearTransaccion && (
                  <Button variant="ghost" title="Crear una transacción con los datos de la compra de Aspel o la Solicitud de pago de esta carpeta"
                    onClick={() => setCrearDesde({ carpeta: ruta[ruta.length - 1], ruta: ruta.slice(0, -1), recargar: ruta.length > 1 ? ruta[ruta.length - 2].id : "raiz" })}>{ligadasActual.length ? "➕ Crear otra" : "➕ Crear transacción"}</Button>
                )}
                {ruta.length > 0 && (
                  <Button variant="ghost" title="Ligar la carpeta abierta a una transacción"
                    onClick={() => setLigarCarpeta({ carpeta: ruta[ruta.length - 1], ruta: ruta.slice(0, -1), recargar: ruta.length > 1 ? ruta[ruta.length - 2].id : "raiz" })}>{ligadasActual.length ? "🔗 Ligar otra" : "🔗 Ligar esta carpeta"}</Button>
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
      {crearDesde && (
        <CrearDesdeCarpetaModal unidad={unidad} carpeta={crearDesde.carpeta} ruta={crearDesde.ruta}
          transacciones={transacciones} proveedores={proveedores}
          alCerrar={() => setCrearDesde(null)}
          alLigarExistente={(t) => {
            if (!window.confirm(`¿Ligar la carpeta "${crearDesde.carpeta.nombre}" a ${t.folio_transaccion || "esa transacción"} en lugar de crear una nueva?`)) return;
            const k = crearDesde.recargar;
            invocarDrive({ accion: "ligar", transaccion_id: t.id, carpeta: crearDesde.carpeta.id, copiar: false })
              .then(() => { setCrearDesde(null); cargar(k); if (k !== actual) cargar(actual); setReconocerTx(t); })
              .catch((e) => alert(e.message || String(e)));
          }}
          onCrear={(seed, carpeta) => {
            const k = crearDesde.recargar;
            setCrearDesde(null);
            onCrearTransaccion(seed, carpeta, (tx) => { cargar(k); if (k !== actual) cargar(actual); if (tx?.id) setReconocerTx(tx); });
          }} />
      )}
      {ligarCarpeta && (
        <LigarCarpetaModal unidad={unidad} carpeta={ligarCarpeta.carpeta} ruta={ligarCarpeta.ruta}
          transacciones={transacciones} proveedores={proveedores}
          alCerrar={() => setLigarCarpeta(null)}
          alLigar={(tx) => { const k = ligarCarpeta.recargar; setLigarCarpeta(null); cargar(k); if (k !== actual) cargar(actual); if (tx?.id) setReconocerTx(tx); }} />
      )}
      {reconocerTx && (
        <ReconocerArchivosModal unidad={unidad} tx={reconocerTx} alCerrar={() => setReconocerTx(null)} />
      )}
      <div style={{ fontSize: 11.5, color: T.textFaint, marginTop: 6 }}>
        Clic en una carpeta para ver su contenido; la flecha solo abre o cierra la rama. El punto azul y las etiquetas azules marcan carpetas ligadas a una transacción.
      </div>
    </div>
  );
}

export function EscaneoDrivePanel({ unidad, transacciones = [], proveedores = [], gruposZona = {}, onCrearTransaccion, onCrearVarias }) {
  const [crearDia, setCrearDia] = useState(false);
  const provDeTx = (t) => (t.proveedor_id && proveedores.find((x) => x.id === t.proveedor_id)?.nombre) || t.proveedor || "sin proveedor";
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
  /* v3.70.0: el escaneo se limita a la carpeta abierta en el panel derecho del explorador. */
  const [foco, setFoco] = useState([]);           // ruta desde la raíz: [{ id, nombre }]
  const [alcance, setAlcance] = useState("");      // qué se escaneó la última vez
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
      const entradas = []; let ligadas = [];
      const fAct = foco;
      const nomFoco = fAct.length ? fAct[fAct.length - 1].nombre : "";
      let porMeses = !fAct.length;
      if (fAct.length) {
        setAvance(`Escaneando ${nomFoco}…`);
        const r = await invocarDrive({ accion: "escanear_carpeta", unidad, carpeta: fAct[fAct.length - 1].id });
        if (r.nivel === "dia") { entradas.push(...r.entradas); ligadas = r.ligadas; }
        else porMeses = true;
      }
      if (porMeses) {
        setAvance("Leyendo los meses…");
        const { meses, raiz, en_raiz } = await invocarDrive({ accion: "meses", unidad });
        if (!meses.length) {
          throw new Error(`En "${raiz || "la raíz"}" no encontré carpetas de mes con el formato MM-MES (p. ej. 12-DIC)` +
            (en_raiz?.length ? `. Lo que hay ahí: ${en_raiz.join(", ")}.` : ": la carpeta se ve vacía para la cuenta conectada (¿está compartida con ella?)."));
        }
        let sel = meses;
        if (fAct.length) {
          const ids = new Set(fAct.map((x) => x.id));
          sel = meses.filter((m) => ids.has(m.id));
          if (!sel.length && /^\d{4}$/.test(nomFoco.trim())) sel = meses.filter((m) => m.anio === Number(nomFoco.trim()));
          if (!sel.length) throw new Error(`"${nomFoco}" no es una carpeta de año, mes, día, región o proveedor: abre una de esas en el explorador (o la raíz para escanear todo).`);
        }
        for (const [i, m] of sel.entries()) {
          setAvance(`Escaneando ${m.nombre}${m.anio !== 2026 ? " " + m.anio : ""} (${i + 1} de ${sel.length})…`);
          const r = await invocarDrive({ accion: "escanear_mes", unidad, mes_id: m.id });
          entradas.push(...r.entradas); ligadas = r.ligadas;
        }
      }
      setAlcance(fAct.length ? fAct.map((x) => x.nombre).join(" › ") : `todo "Programaciones de Pago ${unidad}"`);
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
        {onCrearVarias && <Button variant="ghost" onClick={() => setCrearDia(true)} title="Lee las compras y facturas de las carpetas de un día y crea sus transacciones">📥 Crear del día</Button>}
        <PonerAlDiaDrive unidad={unidad} transacciones={transacciones} />
      </div>
      {crearDia && <CrearDelDiaModal unidad={unidad} transacciones={transacciones} proveedores={proveedores} alCerrar={() => setCrearDia(false)} onCrearVarias={onCrearVarias} />}
      {vista === "ligar" && <>
      <div style={{ fontSize: 12, color: T.textDim, margin: "4px 0 12px", lineHeight: 1.5 }}>
        Recorre la carpeta abierta en el explorador de abajo (un año, mes, día, región o proveedor; en la raíz, todo) y propone a
        qué transacción corresponde cada carpeta que ya existe (por día, región, proveedor y concepto). Revisa y liga las que estén bien; nada se liga solo.
        <div style={{ marginTop: 6, fontSize: 12.5, color: T.text }}>
          Se escaneará: <b>{foco.length ? foco.map((x) => x.nombre).join(" › ") : `todo "Programaciones de Pago ${unidad}"`}</b>
          {filas && alcance && <span style={{ color: T.textFaint }}> · último escaneo: {alcance}</span>}
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <Button onClick={escanear} disabled={ocupado}>{avance ? "Escaneando…" : foco.length ? `Escanear «${foco[foco.length - 1].nombre}»` : "Escanear todo"}</Button>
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
                                {t.folio_transaccion || "(sin folio)"} · {provDeTx(t)} · {t.concepto_detallado || "sin concepto"} · {fmtMonto(t)}{score >= 0.5 ? " ✓" : ""}{otra ? "  (ya elegida en otra carpeta)" : ""}
                              </option>
                            );
                          })}
                        </select>
                      )}
                      {(() => {
                        // v3.90.0: el proveedor de la transacción elegida, a la vista.
                        const tx = f.opciones.find((o) => o.t.id === elegidas[f.clave])?.t;
                        if (!tx) return null;
                        const p = tx.proveedor_id && proveedores.find((x) => x.id === tx.proveedor_id);
                        return (
                          <div style={{ fontSize: 11.5, color: T.textDim, marginTop: 3 }}>
                            Proveedor: <b style={{ color: T.text }}>{p?.nombre || tx.proveedor || "sin proveedor"}</b>
                            {p?.id_sae ? <span style={{ color: T.textFaint }}> · SAE {p.id_sae}</span> : null}
                          </div>
                        );
                      })()}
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
          <ArbolDrive unidad={unidad} transacciones={transacciones} proveedores={proveedores} onCrearTransaccion={onCrearTransaccion} onCambioCarpeta={setFoco} />
        </div>
      </div>
    </div>
  );
}
