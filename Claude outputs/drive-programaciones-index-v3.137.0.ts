// drive-programaciones: crea y llena en Google Drive la carpeta de una
// transacción dentro de "Programaciones de Pago <compañía>":
//   raíz / [AAAA desde 2027] / MM - MES / Pagos <CIA> DDMMAA / Región / 00000-PROVEEDOR
// (v3.75.0: sin subcarpeta por concepto; las transacciones del mismo proveedor y día comparten carpeta)
// y copia ahí sus archivos (factura, XML, soportes, cotización, comprobante y
// los de su Solicitud). También liga una carpeta que alguien creó a mano.
//
// Credenciales de Google: ver google.ts.
// Corre con la sesión de quien la llama: los permisos (RLS) son los de la app.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Falla, tokenDe, tokens } from "./google.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const FOLDER = "application/vnd.google-apps.folder";
const DRIVE = "https://www.googleapis.com/drive/v3";
const MES_ABR = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
// Prefijo del archivo en la carpeta, por categoría del adjunto.
const PREFIJO: Record<string, string> = {
  factura: "FACTURA", xml: "FACTURA", cotizacion: "SOPORTE", soporte: "SOPORTE", specs: "SOPORTE",
  relacionado: "SOPORTE", otro: "SOPORTE", comprobante: "COMPROBANTE", rep: "COMPROBANTE",
  smi: "SOLICITUD", spp: "SPP",
};
// Qué adjuntos de la transacción se copian (el REG no: lo pidieron sin él).
const CATS_TX = ["factura", "xml", "cotizacion", "soporte", "comprobante", "rep", "spp"];

const limpiarNombre = (s: string) =>
  String(s || "").replace(/[\\/:*?"<>|\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");



async function g(unidad: string, url: string, init: RequestInit = {}) {
  const tk = await tokenDe(unidad);
  for (let intento = 0; intento < 4; intento++) {
    const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${tk}`, ...(init.headers || {}) } });
    if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 600 * 2 ** intento)); continue; }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Falla(`Drive: ${d?.error?.message || r.status}`);
    return d;
  }
  throw new Falla("Drive no respondió; intenta de nuevo en un momento.");
}
const COMUN = "supportsAllDrives=true&includeItemsFromAllDrives=true";

async function hijas(unidad: string, padre: string, soloCarpetas = true) {
  const q = `'${esc(padre)}' in parents and trashed=false` + (soloCarpetas ? ` and mimeType='${FOLDER}'` : "");
  const out: { id: string; name: string; mimeType: string; webViewLink?: string }[] = [];
  let page = "";
  do {
    const d = await g(unidad, `${DRIVE}/files?${COMUN}&pageSize=1000&fields=nextPageToken,files(id,name,mimeType,webViewLink)&q=${encodeURIComponent(q)}${page ? "&pageToken=" + page : ""}`);
    out.push(...(d.files || []));
    page = d.nextPageToken || "";
  } while (page);
  return out;
}
async function buscarCarpeta(unidad: string, padre: string, nombre: string) {
  const q = `'${esc(padre)}' in parents and trashed=false and mimeType='${FOLDER}' and name='${esc(nombre)}'`;
  const d = await g(unidad, `${DRIVE}/files?${COMUN}&fields=files(id,name,webViewLink)&q=${encodeURIComponent(q)}`);
  return (d.files || [])[0] || null;
}
async function crearCarpeta(unidad: string, padre: string, nombre: string) {
  return await g(unidad, `${DRIVE}/files?supportsAllDrives=true&fields=id,name,webViewLink`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: nombre, mimeType: FOLDER, parents: [padre] }),
  });
}
/* Comparación tolerante de nombres: "12 - DIC" = "12-DIC" = "12-Dic"; "3181- GUSTAVO" = "03181-GUSTAVO".
   Así se reutiliza la carpeta que ya existe aunque la hayan escrito con otros espacios. */
const normNombre = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().replace(/^\s*0*(\d)/, "$1").replace(/[\s\-_.,]+/g, "");
async function buscarCarpetaFlexible(unidad: string, padre: string, nombre: string) {
  return (await buscarCarpeta(unidad, padre, nombre))
    || (await hijas(unidad, padre)).find((c) => normNombre(c.name) === normNombre(nombre)) || null;
}
async function asegurarCarpeta(unidad: string, padre: string, nombre: string) {
  return (await buscarCarpetaFlexible(unidad, padre, nombre)) || (await crearCarpeta(unidad, padre, nombre));
}
async function meta(unidad: string, id: string) {
  return await g(unidad, `${DRIVE}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,name,mimeType,parents,trashed,webViewLink`);
}

// ---------- Datos ----------
type Tx = {
  id: string; unidad_detectada: string; dia: string | null; zona: string | null; proveedor: string | null;
  proveedor_id: string | null; concepto_detallado: string | null; folio_transaccion: string | null;
  solicitud_id: string | null; solicitud_concepto_id: string | null;
};

async function contexto(sb: ReturnType<typeof createClient>, txId: string) {
  const { data: t, error } = await sb.from("transacciones")
    .select("id, unidad_detectada, dia, zona, proveedor, proveedor_id, concepto_detallado, folio_transaccion, solicitud_id, solicitud_concepto_id")
    .eq("id", txId).maybeSingle();
  if (error) throw new Falla(error.message);
  if (!t) throw new Falla("No encontré la transacción (o no tienes acceso a esa compañía).");
  const tx = t as Tx;
  const unidad = tx.unidad_detectada;
  const { data: par } = await sb.from("solicitudes_parametros").select("drive_prog_raiz").eq("unidad", unidad).maybeSingle();
  const raiz = (par as { drive_prog_raiz?: string } | null)?.drive_prog_raiz;
  if (!raiz) throw new Falla(`${unidad} todavía no tiene carpeta raíz de Programaciones de Pago configurada.`);
  return { tx, unidad, raiz };
}

/* La ruta esperada, sin crear nada. Devuelve qué falta si no se puede. */
async function rutaEsperada(sb: ReturnType<typeof createClient>, tx: Tx, unidad: string) {
  const faltan: string[] = [];
  if (!tx.dia) faltan.push("día de pago");
  let region = "";
  if (!tx.zona) faltan.push("zona");
  else {
    const { data: zs } = await sb.from("zonas").select("nombre, grupo, unidad").eq("unidad", unidad);
    const z = (zs || []).find((x: { nombre: string }) => String(x.nombre).trim().toLowerCase() === String(tx.zona).trim().toLowerCase());
    region = String(z?.grupo || "").trim();
    if (!region) faltan.push(`región (la zona "${tx.zona}" no tiene grupo en Catálogo › Zonas)`);
  }
  let provNombre = "", sae = "";
  if (!tx.proveedor_id) faltan.push("proveedor ligado al catálogo");
  else {
    const { data: p } = await sb.from("proveedores").select("nombre, id_sae").eq("id", tx.proveedor_id).maybeSingle();
    provNombre = limpiarNombre((p as { nombre?: string } | null)?.nombre || tx.proveedor || "");
    sae = String((p as { id_sae?: string } | null)?.id_sae || "").trim().replace(/\D/g, "");
    if (!sae) faltan.push(`ID SAE del proveedor ${provNombre || ""}`.trim());
  }
  const concepto = limpiarNombre(tx.concepto_detallado || "");
  if (faltan.length) return { faltan };
  const [a, m, d] = String(tx.dia).slice(0, 10).split("-");
  const dia6 = `${d}${m}${a.slice(2)}`;
  // Esquema único que crea la app (todas las compañías):
  //   [AAAA desde 2027] / MM - MES / Pagos <CIA> DDMMAA / Región / 00000-PROVEEDOR / Concepto
  // Al buscar se aceptan los formatos anteriores (ver resolverRuta).
  const niveles = [
    ...(Number(a) >= 2027 ? [a] : []),
    `${m} - ${MES_ABR[Number(m) - 1]}`,
    `Pagos ${unidad} ${dia6}`,
    region,
    `${sae.padStart(5, "0")}-${provNombre}`,
  ];
  return { faltan, niveles, concepto, anio: Number(a), mes: `${m} - ${MES_ABR[Number(m) - 1]}`, dia6, region, sae: Number(sae), provNombre };
}

/* Formatos anteriores que se aceptan al buscar:
   - día: cualquier carpeta cuyo nombre contenga el DDMMAA ("101226", "Pagos OSB 101226")
   - proveedor: por su número SAE, con guion o espacio ("00002 CTM", "3181- GUSTAVO…",
     "REVISANDO (00325-ORACLE…)"), y también directo bajo el día cuando no hay región. */
/* v3.105.0: hay carpetas de proveedor con la fecha antepuesta ("101226 00351 LUIS BORIOLI"). La fecha
   no es el código SAE: se brinca y se toma el número que sigue. */
const FECHA_ANTES_PROV = /^\s*\d{6}\s*[-_\s]+\s*(?=\d{1,6}\s*[-_\s]+\s*\D)/;
const sinFechaProv = (n: string) => String(n || "").replace(FECHA_ANTES_PROV, "");
const saeDeNombre = (n: string) => { const m = sinFechaProv(n).match(/(\d{1,6})/); return m ? Number(m[1]) : NaN; };
async function buscarDia(unidad: string, padre: string, dia6: string) {
  return (await hijas(unidad, padre)).find((c) => (String(c.name).match(/\d{6}/) || [])[0] === dia6) || null;
}
async function buscarProveedor(unidad: string, padre: string, sae: number) {
  const hs = (await hijas(unidad, padre)).filter((c) => saeDeNombre(c.name) === sae);
  // Si hay una sin fecha y otra con fecha, primero la de formato normal.
  return hs.find((c) => !FECHA_ANTES_PROV.test(c.name)) || hs[0] || null;
}
type Ruta = { niveles: string[]; anio: number; mes: string; dia6: string; region: string; sae: number; provNombre: string };
/* Recorre (y si crear=true, completa) la ruta hasta la carpeta del proveedor. */
async function resolverRuta(unidad: string, raiz: string, r: Ruta, crear: boolean) {
  const nombres: string[] = [];
  const paso = async (padre: string, encontrada: { id: string; name: string } | null, nuevo: string) => {
    if (encontrada) { nombres.push(encontrada.name); return encontrada.id; }
    if (!crear) return null;
    const c = await crearCarpeta(unidad, padre, nuevo); nombres.push(nuevo); return c.id as string;
  };
  let padre: string | null = raiz;
  if (r.anio >= 2027) padre = await paso(padre, await buscarCarpetaFlexible(unidad, padre, String(r.anio)), String(r.anio));
  if (!padre) return null;
  padre = await paso(padre, await buscarCarpetaFlexible(unidad, padre, r.mes), r.mes);
  if (!padre) return null;
  padre = await paso(padre, await buscarDia(unidad, padre, r.dia6), r.niveles[r.niveles.length - 3]);
  if (!padre) return null;
  const reg = await buscarCarpetaFlexible(unidad, padre, r.region);
  if (!reg) {
    // Formato anterior sin región: el proveedor cuelga directo del día.
    const viejo = await buscarProveedor(unidad, padre, r.sae);
    if (viejo) { nombres.push(viejo.name); return { id: viejo.id as string, nombres }; }
  }
  padre = await paso(padre, reg, r.region);
  if (!padre) return null;
  padre = await paso(padre, await buscarProveedor(unidad, padre, r.sae), r.niveles[r.niveles.length - 1]);
  if (!padre) return null;
  return { id: padre, nombres };
}

async function asegurarCarpetaTx(sb: ReturnType<typeof createClient>, txId: string) {
  const { tx, unidad, raiz } = await contexto(sb, txId);
  const { data: ya } = await sb.from("drive_prog_carpetas").select("*").eq("transaccion_id", tx.id).maybeSingle();
  if (ya) {
    try {
      const m = await meta(unidad, (ya as { carpeta_id: string }).carpeta_id);
      if (!m.trashed) return { tx, unidad, carpeta: { id: m.id, webViewLink: m.webViewLink }, ruta: (ya as { ruta?: string }).ruta, nueva: false };
    } catch { /* la borraron o ya no hay acceso: se vuelve a armar */ }
    await sb.from("drive_prog_carpetas").delete().eq("transaccion_id", tx.id);
  }
  const r = await rutaEsperada(sb, tx, unidad);
  if (r.faltan.length) throw new Falla(`No se puede crear la carpeta: falta ${r.faltan.join(", ")}.`);
  const res = await resolverRuta(unidad, raiz, r as Ruta, true);
  /* v3.75.0: la carpeta de la transacción es la del proveedor (ya no se crea una subcarpeta con
     el concepto). Varias transacciones del mismo proveedor y día quedan juntas en ella. */
  const pm = await meta(unidad, res!.id);
  const carpeta = { id: res!.id as string, webViewLink: pm.webViewLink as string | undefined };
  const ruta = res!.nombres.join(" / ");
  const { error } = await sb.from("drive_prog_carpetas").upsert({
    transaccion_id: tx.id, unidad, carpeta_id: carpeta!.id,
    carpeta_url: carpeta!.webViewLink || `https://drive.google.com/drive/folders/${carpeta!.id}`, ruta, origen: "app",
  });
  if (error) throw new Falla(`No se pudo guardar la liga: ${error.message}`);
  return { tx, unidad, carpeta: carpeta!, ruta, nueva: true };
}

/* v3.83.0: los archivos del expediente los sube a Drive el proceso local con su propia cuenta.
   La cuenta de otra compañía (CTM, ISE) no puede copiarlos; entonces se bajan con la cuenta que
   sí los ve y se suben a la carpeta con la de la compañía. */
async function bajarConAlgunaCuenta(unidad: string, fileId: string) {
  const cuentas = [unidad, ...["OSB", "CTM", "ISE", "CT"].filter((u) => u !== unidad)];
  for (const u of cuentas) {
    let tk = "";
    try { tk = await tokenDe(u); } catch { continue; }
    const r = await fetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${tk}` } });
    if (r.ok) return await r.blob();
  }
  return null;
}
async function subirBlob(unidad: string, carpetaId: string, nombre: string, blob: Blob) {
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify({ name: nombre, parents: [carpetaId] })], { type: "application/json" }));
  fd.append("file", blob, nombre);
  const d = await g(unidad, `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id`, { method: "POST", body: fd });
  return d.id as string;
}

/* v3.113.0: el expediente deja de ser el paso intermedio de las transacciones. Lo que se adjunta
   espera en Supabase (búfer) y, en cuanto la transacción tiene carpeta del día, se sube a ella, queda
   registrado como archivo de la carpeta (vinculado_drive) y se borra del búfer. Si la transacción
   cambia de carpeta, sus archivos se MUEVEN (no se copian). El REG sigue yendo a su expediente. */
const BUCKET = "solicitudes-adjuntos";
async function subirDelBufer(sb: ReturnType<typeof createClient>, unidad: string, txId: string, carpetaId: string) {
  const { data: pend } = await sb.from("adjuntos").select("id, categoria, nombre, mime, storage_path, intentos")
    .eq("entidad", "transaccion").eq("entidad_id", txId).in("categoria", CATS_TX)
    .eq("estado", "en_transito").not("storage_path", "is", null);
  const subidos: string[] = [], errores: string[] = [];
  for (const a of (pend || []) as { id: string; categoria: string; nombre: string; mime: string | null; storage_path: string; intentos: number | null }[]) {
    // Se aparta (en_transito → subiendo) para que dos llamadas no lo suban dos veces.
    const { data: mio } = await sb.from("adjuntos").update({ estado: "subiendo" }).eq("id", a.id).eq("estado", "en_transito").select("id");
    if (!mio?.length) continue;
    const nombre = `${PREFIJO[a.categoria] || "SOPORTE"} - ${limpiarNombre(a.nombre)}`;
    try {
      const { data: blob, error } = await sb.storage.from(BUCKET).download(a.storage_path);
      if (error || !blob) throw new Error(error?.message || "no se pudo leer del búfer");
      const fd = new FormData();
      fd.append("metadata", new Blob([JSON.stringify({ name: nombre, parents: [carpetaId] })], { type: "application/json" }));
      fd.append("file", blob, nombre);
      const d = await g(unidad, `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink`, { method: "POST", body: fd });
      const { error: e2 } = await sb.from("adjuntos").update({
        drive_file_id: d.id, drive_link: d.webViewLink || null, estado: "en_drive", vinculado_drive: true,
        storage_path: null, ultimo_error: null, verificado_en: new Date().toISOString(),
      }).eq("id", a.id);
      if (e2) throw new Error(e2.message);
      await sb.storage.from(BUCKET).remove([a.storage_path]);   // si falla, queda un objeto huérfano: el archivo ya está a salvo
      subidos.push(nombre);
    } catch (e) {
      await sb.from("adjuntos").update({ estado: "en_transito", ultimo_error: String((e as Error).message || e).slice(0, 500), intentos: (a.intentos || 0) + 1 }).eq("id", a.id);
      errores.push(`${a.nombre}: ${(e as Error).message}`);
    }
  }
  return { subidos, errores };
}
/* Mueve un archivo a la carpeta. Si Drive no deja moverlo (es de otra cuenta), lo copia y manda el
   original a la papelera; devuelve el id con el que queda. */
async function moverA(unidad: string, fileId: string, carpetaId: string, nombre?: string) {
  const m = await meta(unidad, fileId);
  const padres: string[] = m.parents || [];
  if (padres.includes(carpetaId)) return { id: fileId, movido: false };
  // Ya está en una subcarpeta de la carpeta (p. ej. "SOPORTE F-22C42"): se queda donde está.
  for (const p of padres) {
    try { const mp = await meta(unidad, p); if ((mp.parents || []).includes(carpetaId)) return { id: fileId, movido: false }; } catch { /* */ }
  }
  try {
    await g(unidad, `${DRIVE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&addParents=${encodeURIComponent(carpetaId)}&removeParents=${encodeURIComponent(padres.join(","))}&fields=id`,
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
    return { id: fileId, movido: true };
  } catch (e) {
    const blob = await bajarConAlgunaCuenta(unidad, fileId);
    if (!blob) throw e;
    const nuevo = await subirBlob(unidad, carpetaId, nombre || m.name, blob);
    try { await g(unidad, `${DRIVE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) }); } catch { /* sin permiso: se queda */ }
    return { id: nuevo, movido: true };
  }
}
/* Los archivos de la transacción que viven en su carpeta (vinculados) y quedaron en otra: se mueven. */
async function moverVinculados(sb: ReturnType<typeof createClient>, unidad: string, txId: string, carpetaId: string) {
  const { data: vs } = await sb.from("adjuntos").select("id, nombre, drive_file_id")
    .eq("entidad", "transaccion").eq("entidad_id", txId).eq("vinculado_drive", true).eq("estado", "en_drive").not("drive_file_id", "is", null);
  const movidos: string[] = [], errores: string[] = [];
  for (const a of (vs || []) as { id: string; nombre: string; drive_file_id: string }[]) {
    try {
      // Si la carpeta guarda otras transacciones y el archivo también es de ellas, se queda donde está.
      const r = await moverA(unidad, a.drive_file_id, carpetaId, a.nombre);
      if (r.id !== a.drive_file_id) await sb.from("adjuntos").update({ drive_file_id: r.id, drive_link: `https://drive.google.com/file/d/${r.id}/view` }).eq("id", a.id);
      if (r.movido) movidos.push(a.nombre);
    } catch (e) { errores.push(`${a.nombre}: ${(e as Error).message}`); }
  }
  return { movidos, errores };
}

async function sincronizar(sb: ReturnType<typeof createClient>, txId: string, soloPropios = false) {
  const { tx, unidad, carpeta, ruta, nueva } = await asegurarCarpetaTx(sb, txId);
  const mv = await moverVinculados(sb, unidad, tx.id, carpeta.id);
  const bu = await subirDelBufer(sb, unidad, tx.id, carpeta.id);
  if (soloPropios) {
    return { ok: true, transaccion_id: tx.id, folio: tx.folio_transaccion, carpeta_id: carpeta.id,
      carpeta_url: carpeta.webViewLink || `https://drive.google.com/drive/folders/${carpeta.id}`, ruta, nueva,
      copiados: [...bu.subidos, ...mv.movidos], pendientes: [], errores: [...mv.errores, ...bu.errores] };
  }
  // Adjuntos de la transacción + los de su Solicitud (y del concepto de la Solicitud).
  const lista: { id: string; categoria: string; nombre: string; drive_file_id: string | null; storage_path: string | null; mime: string | null }[] = [];
  const sel = "id, categoria, nombre, drive_file_id, storage_path, mime, estado";
  // v3.81.0: los reconocidos en la carpeta ligada (vinculado_drive) ya están en ella: no se copian.
  const a1 = await sb.from("adjuntos").select(sel).eq("entidad", "transaccion").eq("entidad_id", tx.id).in("categoria", CATS_TX).neq("estado", "por_borrar").eq("vinculado_drive", false).not("drive_file_id", "is", null);
  lista.push(...(a1.data || []));
  if (tx.solicitud_id) {
    const a2 = await sb.from("adjuntos").select(sel).eq("entidad", "solicitud").eq("entidad_id", tx.solicitud_id).neq("estado", "por_borrar");
    lista.push(...(a2.data || []));
  }
  if (tx.solicitud_concepto_id) {
    const a3 = await sb.from("adjuntos").select(sel).eq("entidad", "solicitud_concepto").eq("entidad_id", tx.solicitud_concepto_id).neq("estado", "por_borrar");
    lista.push(...(a3.data || []));
  }
  /* Un archivo cuenta como "ya copiado" solo si su copia sigue existiendo DENTRO
     de la carpeta actual. Si la borraron, la movieron, o la transacción se ligó
     a otra carpeta después, el registro viejo se descarta y se vuelve a copiar. */
  const { data: hechos } = await sb.from("drive_prog_archivos").select("id, adjunto_id, drive_file_id").eq("transaccion_id", tx.id);
  const yaCopiados = new Set<string>();
  for (const h of (hechos || []) as { id: string; adjunto_id: string; drive_file_id: string }[]) {
    let vigente = false;
    try {
      const m = await meta(unidad, h.drive_file_id);
      if (!m.trashed && (m.parents || []).includes(carpeta.id)) vigente = true;
      else if (!m.trashed) {
        // v3.113.0: la transacción cambió de carpeta: la copia se mueve, no se hace otra.
        const r = await moverA(unidad, h.drive_file_id, carpeta.id);
        if (r.id !== h.drive_file_id) await sb.from("drive_prog_archivos").update({ drive_file_id: r.id }).eq("id", h.id);
        vigente = true;
      }
    } catch { vigente = false; }
    if (vigente) yaCopiados.add(h.adjunto_id);
    else await sb.from("drive_prog_archivos").delete().eq("id", h.id);
  }
  const copiados: string[] = [], pendientes: string[] = [], errores: string[] = [];
  for (const a of lista) {
    if (yaCopiados.has(a.id)) continue;
    const nombre = `${PREFIJO[a.categoria] || "SOPORTE"} - ${limpiarNombre(a.nombre)}`;
    try {
      let nuevoId = "";
      if (a.drive_file_id) {
        try {
          const d = await g(unidad, `${DRIVE}/files/${encodeURIComponent(a.drive_file_id)}/copy?supportsAllDrives=true&fields=id`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: nombre, parents: [carpeta.id] }),
          });
          nuevoId = d.id;
        } catch (e) {
          const blob = await bajarConAlgunaCuenta(unidad, a.drive_file_id);
          if (!blob) throw e;
          nuevoId = await subirBlob(unidad, carpeta.id, nombre, blob);
        }
      } else if (a.storage_path) {
        // Todavía no pasa a Drive: se baja del almacenamiento de Supabase y se sube.
        const { data: blob, error } = await sb.storage.from("solicitudes-adjuntos").download(a.storage_path);
        if (error || !blob) throw new Error(error?.message || "no se pudo descargar");
        const fd = new FormData();
        fd.append("metadata", new Blob([JSON.stringify({ name: nombre, parents: [carpeta.id] })], { type: "application/json" }));
        fd.append("file", blob, nombre);
        const d = await g(unidad, `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id`, { method: "POST", body: fd });
        nuevoId = d.id;
      } else { pendientes.push(a.nombre); continue; }
      await sb.from("drive_prog_archivos").insert({ transaccion_id: tx.id, adjunto_id: a.id, drive_file_id: nuevoId, nombre });
      copiados.push(nombre);
    } catch (e) { errores.push(`${a.nombre}: ${(e as Error).message}`); }
  }
  await sb.from("drive_prog_carpetas").update({ sincronizado_en: new Date().toISOString() }).eq("transaccion_id", tx.id);
  return {
    ok: true, transaccion_id: tx.id, folio: tx.folio_transaccion, carpeta_id: carpeta.id,
    carpeta_url: carpeta.webViewLink || `https://drive.google.com/drive/folders/${carpeta.id}`, ruta, nueva,
    copiados: [...bu.subidos, ...mv.movidos, ...copiados], pendientes, errores: [...mv.errores, ...bu.errores, ...errores],
  };
}

/* Liga una carpeta existente (pegada como liga o id) a la transacción, si está dentro de la raíz. */
async function ligar(sb: ReturnType<typeof createClient>, txId: string, carpetaTxt: string, copiar = true, origen = "ligada") {
  const { tx, unidad, raiz } = await contexto(sb, txId);
  const id = (String(carpetaTxt).match(/folders\/([A-Za-z0-9_-]{10,})/) || String(carpetaTxt).match(/[?&]id=([A-Za-z0-9_-]{10,})/) || [null, String(carpetaTxt).trim()])[1];
  if (!id || !/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new Falla("Esa liga no parece de una carpeta de Drive.");
  const m = await meta(unidad, id);
  if (m.mimeType !== FOLDER) throw new Falla("La liga es de un archivo, no de una carpeta.");
  if (m.trashed) throw new Falla("Esa carpeta está en la papelera.");
  // Debe colgar de la raíz de Programaciones de esta compañía.
  const nombres = [m.name];
  let p = (m.parents || [])[0], dentro = false;
  for (let i = 0; i < 10 && p; i++) {
    if (p === raiz) { dentro = true; break; }
    const mp = await meta(unidad, p);
    nombres.unshift(mp.name);
    p = (mp.parents || [])[0];
  }
  if (!dentro) throw new Falla(`Esa carpeta no está dentro de "Programaciones de Pago ${unidad}".`);
  // v3.71.0: una carpeta puede guardar varias transacciones (ya no se rechaza si tiene otra).
  const { error } = await sb.from("drive_prog_carpetas").upsert({
    transaccion_id: tx.id, unidad, carpeta_id: id, carpeta_url: m.webViewLink || `https://drive.google.com/drive/folders/${id}`,
    ruta: nombres.join(" / "), origen,
  });
  if (error) throw new Falla(`No se pudo guardar la liga: ${error.message}`);
  const folioCompra = await folioCompraDeCarpeta(sb, tx.id, unidad, id);
  const res = !copiar ? await sincronizar(sb, txId, true) : await sincronizar(sb, txId);
  return { ...(res as Record<string, unknown>), ...folioCompra };
}

/* v3.136.0: al ligar, si en la carpeta hay UN archivo de la compra de SAE (PDF que empieza con P,
   excepto PO = orden de compra), su nombre es el folio de compra: se pone en la transacción si no
   tiene uno. Con varias compras en la carpeta no se adivina; se devuelven para que la app avise. */
async function folioCompraDeCarpeta(sb: ReturnType<typeof createClient>, txId: string, unidad: string, carpetaId: string) {
  try {
    const arch = (await hijas(unidad, carpetaId, false)).filter((f) => f.mimeType !== FOLDER);
    const compras = [...new Set(arch.map((f) => String(f.name || "").trim())
      .filter((n) => /^P(?!O)[^.]*.*\.pdf$/i.test(n))
      .map((n) => n.replace(/\.pdf$/i, "").replace(/\s*\(\d+\)\s*$/, "").trim().toUpperCase()))];
    if (compras.length !== 1) return { compras_en_carpeta: compras, folio_compra_puesto: null };
    const { data: cur } = await sb.from("transacciones").select("folio_compra_sae").eq("id", txId).maybeSingle();
    const actual = String((cur as { folio_compra_sae?: string } | null)?.folio_compra_sae || "").trim();
    if (actual) return { compras_en_carpeta: compras, folio_compra_puesto: null, folio_compra_actual: actual };
    const { error } = await sb.from("transacciones").update({ folio_compra_sae: compras[0] }).eq("id", txId);
    return { compras_en_carpeta: compras, folio_compra_puesto: error ? null : compras[0], folio_compra_error: error?.message || null };
  } catch (e) {
    return { compras_en_carpeta: [], folio_compra_puesto: null, folio_compra_error: String((e as Error)?.message || e) };
  }
}

/* Carpetas que ya existen bajo el proveedor (día/región/proveedor) para elegir y ligar. */
async function candidatas(sb: ReturnType<typeof createClient>, txId: string) {
  const { tx, unidad, raiz } = await contexto(sb, txId);
  const r = await rutaEsperada(sb, tx, unidad);
  if (r.faltan.length) return { ok: true, faltan: r.faltan, carpetas: [] };
  const res = await resolverRuta(unidad, raiz, r as Ruta, false);
  if (!res) return { ok: true, faltan: [], ruta: r.niveles!.join(" / "), carpetas: [] };
  const padre = res.id;
  // v3.75.0: la propia carpeta del proveedor va primero (es donde se guardan ahora); luego sus subcarpetas.
  const pm = await meta(unidad, padre);
  const lista = [{ id: padre, name: res.nombres[res.nombres.length - 1] || pm.name, mimeType: FOLDER, webViewLink: pm.webViewLink }, ...(await hijas(unidad, padre))];
  const { data: ligadas } = await sb.from("drive_prog_carpetas").select("carpeta_id, transaccion_id").in("carpeta_id", lista.map((e) => e.id).concat(["-"]));
  const de = new Map((ligadas || []).map((x: { carpeta_id: string; transaccion_id: string }) => [x.carpeta_id, x.transaccion_id]));
  return {
    ok: true, faltan: [], ruta: res.nombres.join(" / "),
    carpetas: lista.map((e) => ({ id: e.id, nombre: e.name, url: e.webViewLink, ligada_a: de.get(e.id) || null })),
  };
}

/* ---------- Escaneo de lo que ya existe (para ligar carpetas hechas a mano) ---------- */
async function enPool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>) {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}
async function raizDe(sb: ReturnType<typeof createClient>, unidad: string) {
  const { data: puede } = await sb.rpc("puede_editar_unidad", { u: unidad });
  if (!puede) throw new Falla(`No tienes permiso de edición en ${unidad}.`);
  const { data: par } = await sb.from("solicitudes_parametros").select("drive_prog_raiz").eq("unidad", unidad).maybeSingle();
  const raiz = (par as { drive_prog_raiz?: string } | null)?.drive_prog_raiz;
  if (!raiz) throw new Falla(`${unidad} todavía no tiene carpeta raíz de Programaciones de Pago configurada.`);
  return raiz;
}
/* Meses disponibles: los "MM-MES" en la raíz (2026) y dentro de carpetas "AAAA". */
async function meses(sb: ReturnType<typeof createClient>, unidad: string) {
  const raiz = await raizDe(sb, unidad);
  // Diagnóstico: si la cuenta del token no ve la raíz, Drive contesta "not found".
  let infoRaiz: { name?: string } = {};
  try { infoRaiz = await meta(unidad, raiz); }
  catch (e) { throw new Falla(`La cuenta conectada no puede ver la carpeta raíz de ${unidad} (${(e as Error).message}). Compártela con esa cuenta como Editor.`); }
  const enRaiz = await hijas(unidad, raiz);
  const out: { id: string; nombre: string; anio: number }[] = [];
  for (const c of enRaiz) {
    if (/^\s*\d{1,2}\s*[-_ ]\s*[A-Za-zÁÉÍÓÚáéíóú]{3,}/.test(c.name)) out.push({ id: c.id, nombre: c.name, anio: 2026 });
    else if (/^\d{4}$/.test(c.name)) {
      for (const m of await hijas(unidad, c.id)) if (/^\s*\d{1,2}\s*[-_ ]\s*[A-Za-zÁÉÍÓÚáéíóú]{3,}/.test(m.name)) out.push({ id: m.id, nombre: m.name, anio: Number(c.name) });
    }
  }
  return { ok: true, raiz: infoRaiz.name || "", en_raiz: enRaiz.map((c) => c.name).slice(0, 40),
    meses: out.sort((a, b) => a.anio - b.anio || a.nombre.localeCompare(b.nombre)) };
}
/* Un mes: día / región / proveedor, con las subcarpetas de cada proveedor y cuántos archivos sueltos tiene. */
type Nodo = { id: string; name: string; webViewLink?: string };
const esProvCarpeta = (n: string) => /^\s*(REVISANDO\s*\(\s*)?\d{1,6}/i.test(sinFechaProv(n));
async function escanearMes(sb: ReturnType<typeof createClient>, unidad: string, mesId: string) {
  await raizDe(sb, unidad);
  const dias = (await hijas(unidad, mesId)).filter((d) => /\d{6}/.test(d.name));
  return await escanearDias(sb, unidad, dias);
}
async function escanearDias(sb: ReturnType<typeof createClient>, unidad: string, dias: Nodo[]) {
  const esProv = esProvCarpeta;
  const bajoDia = (await enPool(dias, 6, async (d) => (await hijas(unidad, d.id)).map((c) => ({ dia: d, c })))).flat();
  // Proveedor directo bajo el día = formato anterior sin región.
  const provsDirectos = bajoDia.filter((x) => esProv(x.c.name)).map((x) => ({ dia: x.dia, region: { id: "", name: "" } as Nodo, prov: x.c }));
  const regiones = bajoDia.filter((x) => !esProv(x.c.name)).map((x) => ({ dia: x.dia, region: x.c }));
  const provsEnRegion = (await enPool(regiones, 6, async (x) => (await hijas(unidad, x.region.id)).map((p) => ({ ...x, prov: p })))).flat();
  return await armarEntradas(sb, unidad, [...provsDirectos, ...provsEnRegion]);
}
async function armarEntradas(sb: ReturnType<typeof createClient>, unidad: string, provs: { dia: Nodo; region: Nodo; prov: Nodo }[]) {
  const entradas = await enPool(provs, 6, async (x) => {
    const todo = await hijas(unidad, x.prov.id, false);
    return {
      dia: x.dia.name, region: x.region.name,
      proveedor: { id: x.prov.id, nombre: x.prov.name, url: x.prov.webViewLink },
      subcarpetas: todo.filter((f) => f.mimeType === FOLDER).map((f) => ({ id: f.id, nombre: f.name, url: f.webViewLink })),
      archivos: todo.filter((f) => f.mimeType !== FOLDER).length,
    };
  });
  const { data: ligadas } = await sb.from("drive_prog_carpetas").select("carpeta_id, transaccion_id").eq("unidad", unidad);
  return { ok: true, entradas, ligadas: ligadas || [] };
}

/* v3.70.0: escanea solo la carpeta enfocada en el explorador (un día, una región, un proveedor
   o una carpeta de concepto, que cuenta como la de su proveedor). Arriba del día (año, mes o
   raíz) contesta nivel "arriba" y la app recorre los meses que correspondan. */
async function escanearCarpeta(sb: ReturnType<typeof createClient>, unidad: string, carpetaId: string) {
  const raiz = await raizDe(sb, unidad);
  if (!carpetaId || carpetaId === raiz) return { ok: true, nivel: "arriba", cadena: [] };
  const cadena: Nodo[] = [];
  let p: string | undefined = carpetaId;
  for (let i = 0; i < 10 && p && p !== raiz; i++) {
    const m = await meta(unidad, p);
    cadena.unshift({ id: m.id, name: m.name, webViewLink: m.webViewLink });
    p = (m.parents || [])[0];
  }
  if (p !== raiz) throw new Falla("Esa carpeta no está dentro de la raíz de Programaciones de Pago.");
  const iDia = cadena.findIndex((c) => /(^|\D)\d{6}(\D|$)/.test(c.name) && !/^\s*(REVISANDO\s*\(\s*)?\d{1,5}\s*[-\s]/i.test(c.name) && !FECHA_ANTES_PROV.test(c.name));
  if (iDia < 0) return { ok: true, nivel: "arriba", cadena: cadena.map((c) => ({ id: c.id, nombre: c.name })) };
  const dia = cadena[iDia];
  const resto = cadena.slice(iDia + 1);
  const sinRegion = { id: "", name: "" } as Nodo;
  let res;
  if (!resto.length) res = await escanearDias(sb, unidad, [dia]);
  else if (esProvCarpeta(resto[0].name)) res = await armarEntradas(sb, unidad, [{ dia, region: sinRegion, prov: resto[0] }]);
  else if (resto[1]) res = await armarEntradas(sb, unidad, [{ dia, region: resto[0], prov: resto[1] }]);
  else res = await armarEntradas(sb, unidad, (await hijas(unidad, resto[0].id)).map((pr) => ({ dia, region: resto[0], prov: pr })));
  return { ...res, nivel: "dia", cadena: cadena.map((c) => ({ id: c.id, nombre: c.name })) };
}

/* ---------- Árbol: lista el contenido de una carpeta dentro de la raíz ---------- */
/* Solo carpetas que cuelgan de la raíz de Programaciones de esta compañía. */
async function verificarDentro(unidad: string, raiz: string, id: string) {
  if (id === raiz) return;
  let p = id;
  for (let i = 0; i < 9 && p; i++) {
    const m = await meta(unidad, p);
    if (i === 0 && m.mimeType !== FOLDER) throw new Falla("Solo se puede subir a una carpeta.");
    p = (m.parents || [])[0];
    if (p === raiz) return;
  }
  throw new Falla("Esa carpeta no está dentro de la raíz de Programaciones de Pago.");
}

/* Sube un archivo (base64) a una carpeta dentro de la raíz. */
async function subir(sb: ReturnType<typeof createClient>, unidad: string, carpetaId: string, nombre: string, mime: string, b64: string) {
  const raiz = await raizDe(sb, unidad);
  if (!carpetaId) throw new Falla("Falta la carpeta destino.");
  await verificarDentro(unidad, raiz, carpetaId);
  const limpio = limpiarNombre(nombre) || "archivo";
  if (!b64) throw new Falla("El archivo llegó vacío.");
  if (b64.length > 34_000_000) throw new Falla("El archivo es demasiado grande (máximo ~25 MB).");
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify({ name: limpio, parents: [carpetaId] })], { type: "application/json" }));
  fd.append("file", new Blob([bin], { type: mime || "application/octet-stream" }), limpio);
  const d = await g(unidad, `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,size,modifiedTime,iconLink`, { method: "POST", body: fd });
  return { ok: true, archivo: { id: d.id, nombre: d.name, url: d.webViewLink, tamano: d.size ? Number(d.size) : null, modificado: d.modifiedTime, icono: d.iconLink } };
}

async function listar(sb: ReturnType<typeof createClient>, unidad: string, carpetaId?: string) {
  const raiz = await raizDe(sb, unidad);
  const id = carpetaId || raiz;
  await verificarDentro(unidad, raiz, id);
  const q = `'${esc(id)}' in parents and trashed=false`;
  const items: { id: string; name: string; mimeType: string; webViewLink?: string; iconLink?: string; size?: string; modifiedTime?: string }[] = [];
  let page = "";
  do {
    const d = await g(unidad, `${DRIVE}/files?${COMUN}&pageSize=1000&orderBy=folder,name&fields=nextPageToken,files(id,name,mimeType,webViewLink,iconLink,size,modifiedTime)&q=${encodeURIComponent(q)}${page ? "&pageToken=" + page : ""}`);
    items.push(...(d.files || []));
    page = d.nextPageToken || "";
  } while (page);
  const carpetas = items.filter((x) => x.mimeType === FOLDER).map((x) => x.id);
  const ligadas: Record<string, { transaccion_id: string; folio: string; concepto: string }[]> = {};
  if (carpetas.length) {
    const { data } = await sb.from("drive_prog_carpetas").select("carpeta_id, transaccion_id").in("carpeta_id", carpetas);
    const txIds = (data || []).map((x: { transaccion_id: string }) => x.transaccion_id);
    const { data: txs } = txIds.length
      ? await sb.from("transacciones").select("id, folio_transaccion, concepto_detallado").in("id", txIds)
      : { data: [] };
    const porId = new Map((txs || []).map((t: { id: string; folio_transaccion: string; concepto_detallado: string }) => [t.id, t]));
    for (const x of (data || []) as { carpeta_id: string; transaccion_id: string }[]) {
      const t = porId.get(x.transaccion_id) as { folio_transaccion?: string; concepto_detallado?: string } | undefined;
      (ligadas[x.carpeta_id] ||= []).push({ transaccion_id: x.transaccion_id, folio: t?.folio_transaccion || "", concepto: t?.concepto_detallado || "" });
    }
  }
  return {
    ok: true, carpeta_id: id, es_raiz: id === raiz,
    items: items.map((x) => ({
      id: x.id, nombre: x.name, carpeta: x.mimeType === FOLDER, mime: x.mimeType, url: x.webViewLink,
      icono: x.iconLink, tamano: x.size ? Number(x.size) : null, modificado: x.modifiedTime || null,
      ligada: (ligadas[x.id] || [])[0] || null,
      ligadas: (ligadas[x.id] || []).sort((a, b) => String(a.folio).localeCompare(String(b.folio))),
    })),
  };
}

/* v3.65.0: buscar carpetas/archivos por nombre dentro de la raíz (Drive busca por palabra que empieza con el texto). */
async function buscar(sb: ReturnType<typeof createClient>, unidad: string, texto: string) {
  const raiz = await raizDe(sb, unidad);
  const t = String(texto || "").replace(/['\\]/g, " ").trim().slice(0, 60);
  if (t.length < 2) return { ok: true, resultados: [] };
  const q = `name contains '${esc(t)}' and trashed=false`;
  const d = await g(unidad, `${DRIVE}/files?${COMUN}&pageSize=60&fields=files(id,name,mimeType,parents,webViewLink,iconLink,size,modifiedTime)&q=${encodeURIComponent(q)}`);
  const cache = new Map<string, { nombre: string; padre: string | null }>();
  const subir = async (id: string) => {
    if (!cache.has(id)) {
      try { const m = await meta(unidad, id); cache.set(id, { nombre: m.name, padre: (m.parents || [])[0] || null }); }
      catch { cache.set(id, { nombre: "", padre: null }); }
    }
    return cache.get(id)!;
  };
  // deno-lint-ignore no-explicit-any
  const files: any[] = d.files || [];
  const res = await enPool(files, 6, async (f) => {
    const ruta: { id: string; nombre: string }[] = [];
    let p: string | null = (f.parents || [])[0] || null;
    for (let i = 0; i < 9 && p; i++) {
      if (p === raiz) return { f, ruta: ruta.reverse() };
      const m = await subir(p);
      ruta.push({ id: p, nombre: m.nombre });
      p = m.padre;
    }
    return null;
  });
  const dentro = res.filter(Boolean).slice(0, 30) as { f: any; ruta: { id: string; nombre: string }[] }[];
  return {
    ok: true,
    resultados: dentro.map(({ f, ruta }) => ({
      id: f.id, nombre: f.name, carpeta: f.mimeType === FOLDER, url: f.webViewLink, icono: f.iconLink,
      tamano: f.size ? Number(f.size) : null, modificado: f.modifiedTime || null, ruta,
    })),
  };
}

/* v3.67.0: baja un archivo (p. ej. la compra de Aspel en PDF) para leerlo en la app.
   Con solo drive.file Google no deja abrir archivos que subieron otras personas:
   hace falta volver a autorizar la cuenta con drive.readonly. */
async function descargar(sb: ReturnType<typeof createClient>, unidad: string, archivoId: string) {
  const raiz = await raizDe(sb, unidad);
  if (!archivoId) throw new Falla("Falta el archivo.");
  const m = await g(unidad, `${DRIVE}/files/${encodeURIComponent(archivoId)}?supportsAllDrives=true&fields=id,name,mimeType,parents,size,trashed`);
  if (m.mimeType === FOLDER) throw new Falla("Eso es una carpeta, no un archivo.");
  if (m.trashed) throw new Falla("El archivo está en la papelera.");
  const padre = (m.parents || [])[0];
  if (!padre) throw new Falla("No pude ubicar la carpeta del archivo.");
  await verificarDentro(unidad, raiz, padre);
  if (Number(m.size || 0) > 10 * 1048576) throw new Falla("El archivo pesa más de 10 MB.");
  let tk = await tokenDe(unidad);
  let r = await fetch(`${DRIVE}/files/${encodeURIComponent(archivoId)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${tk}` } });
  if (r.status === 403 || r.status === 404) {
    // Reintento con un token nuevo, por si el secreto se cambió hace poco.
    tokens.delete(unidad);
    tk = await tokenDe(unidad);
    r = await fetch(`${DRIVE}/files/${encodeURIComponent(archivoId)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${tk}` } });
  }
  if (!r.ok) {
    if (r.status === 403 || r.status === 404) {
      // ¿La autorización trae el permiso de lectura de Drive?
      let scopes = "";
      try { const ti = await (await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(tk)}`)).json(); scopes = String(ti.scope || ""); } catch { /* sin dato */ }
      const tieneLectura = /auth\/drive\.readonly|auth\/drive(\s|$)/.test(scopes);
      if (!tieneLectura) {
        throw new Falla(`La autorización de Google de ${unidad} no incluye el permiso para leer archivos de Drive. Corre otra vez "python autorizar_cuenta_google.py ${unidad}", acepta "Ver y descargar todos tus archivos de Google Drive" y reemplaza el secreto GOOGLE_REFRESH_TOKEN_${unidad} en Supabase. Mientras tanto, baja el PDF y arrástralo aquí.`);
      }
      throw new Falla(`La cuenta de Google de ${unidad} ya tiene permiso de lectura, pero no puede abrir este archivo: probablemente no está compartido con ella. Compártelo (o su carpeta) con esa cuenta, o baja el PDF y arrástralo aquí.`);
    }
    throw new Falla(`Drive no entregó el archivo (${r.status}).`);
  }
  const b = new Uint8Array(await r.arrayBuffer());
  let x = ""; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return { ok: true, nombre: m.name, mime: m.mimeType, base64: btoa(x) };
}

/* v3.137.0: abrir un comprobante de pago guardado en Drive sin dar acceso a la carpeta.
   Solo lee la base con los permisos del usuario (si no ve la transacción, no ve el comprobante)
   y entrega ESE archivo, bajado con la cuenta de Google de la compañía. */
async function abrirAdjunto(sb: ReturnType<typeof createClient>, adjuntoId: string) {
  if (!adjuntoId) throw new Falla("Falta el adjunto.");
  const { data: a, error } = await sb.from("adjuntos").select("id, entidad, entidad_id, categoria, nombre, mime, drive_file_id, estado").eq("id", adjuntoId).maybeSingle();
  if (error) throw new Falla(error.message);
  const adj = a as { entidad: string; entidad_id: string; categoria: string; nombre: string; mime: string; drive_file_id: string; estado: string } | null;
  if (!adj || adj.estado === "por_borrar") throw new Falla("Ese archivo ya no está.");
  if (adj.categoria !== "comprobante") throw new Falla("Solo se abren así los comprobantes de pago.");
  if (adj.entidad !== "transaccion" || !adj.drive_file_id) throw new Falla("Este comprobante no está en Drive.");
  const { data: t } = await sb.from("transacciones").select("id, unidad_detectada").eq("id", adj.entidad_id).maybeSingle();
  const unidad = (t as { unidad_detectada?: string } | null)?.unidad_detectada;
  if (!unidad) throw new Falla("No tienes acceso a la transacción de este comprobante.");
  const url = `${DRIVE}/files/${encodeURIComponent(adj.drive_file_id)}?alt=media&supportsAllDrives=true`;
  let tk = await tokenDe(unidad);
  let r = await fetch(url, { headers: { Authorization: `Bearer ${tk}` } });
  if (r.status === 401 || r.status === 403) { tokens.delete(unidad); tk = await tokenDe(unidad); r = await fetch(url, { headers: { Authorization: `Bearer ${tk}` } }); }
  if (!r.ok) throw new Falla(r.status === 404 ? "El comprobante ya no está en Drive (se movió o se borró)." : `Drive no entregó el comprobante (${r.status}).`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.length > 15 * 1048576) throw new Falla("El comprobante pesa más de 15 MB.");
  let x = ""; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return { ok: true, nombre: adj.nombre, mime: r.headers.get("content-type") || adj.mime || "application/pdf", base64: btoa(x) };
}

/* ---------- Correo (Gmail) ---------- */
/* La carpeta del día de pago (para la liga de "Soportes" del correo), sin crear nada. */
async function carpetaDia(sb: ReturnType<typeof createClient>, unidad: string, fecha: string) {
  const raiz = await raizDe(sb, unidad);
  const [a, m, d] = String(fecha).slice(0, 10).split("-");
  if (!a || !m || !d) throw new Falla("Fecha inválida.");
  let padre: { id: string; name: string } | null = { id: raiz, name: "" };
  if (Number(a) >= 2027) padre = await buscarCarpetaFlexible(unidad, padre.id, a);
  if (padre) padre = await buscarCarpetaFlexible(unidad, padre.id, `${m} - ${MES_ABR[Number(m) - 1]}`);
  const dia = padre ? await buscarDia(unidad, padre.id, `${d}${m}${a.slice(2)}`) : null;
  return { ok: true, carpeta: dia ? { id: dia.id, nombre: dia.name, url: (dia as { webViewLink?: string }).webViewLink || `https://drive.google.com/drive/folders/${dia.id}` } : null };
}

const b64Utf8 = (s: string) => { const b = new TextEncoder().encode(s); let x = ""; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(x); };
const encabezado = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64Utf8(s)}?=`);
const partir76 = (s: string) => s.replace(/(.{76})/g, "$1\r\n");
const listaCorreos = (s?: string) => String(s || "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

/* Solo pueden enviar las cuentas remitentes (las de Paco en cada compañía,
   Catálogo › Correos): el resto de los usuarios no envía correos. */
async function verificarPuedeEnviar(sb: ReturnType<typeof createClient>, email: string) {
  const { data } = await sb.from("solicitudes_parametros").select("correo_remitente");
  const permitidos = new Set((data || []).map((r: { correo_remitente?: string }) => String(r.correo_remitente || "").trim().toLowerCase()).filter(Boolean));
  if (!permitidos.has(String(email || "").trim().toLowerCase())) {
    throw new Falla("Tu usuario no tiene permiso para enviar correos desde la app.");
  }
}

async function enviarCorreo(sb: ReturnType<typeof createClient>, body: {
  unidad?: string; para?: string; cc?: string; cco?: string; asunto?: string; html?: string;
  adjunto?: { nombre: string; mime: string; base64: string } | null; referencia_id?: string; tipo?: string;
}) {
  const unidad = body.unidad || "";
  await raizDe(sb, unidad); // valida permiso de edición en la compañía
  // Catálogo › Correos: remitente y si el envío está habilitado para la compañía.
  const { data: cfg } = await sb.from("solicitudes_parametros").select("correo_remitente, correo_envio_habilitado").eq("unidad", unidad).maybeSingle();
  const remitente = String((cfg as { correo_remitente?: string } | null)?.correo_remitente || "").trim();
  if (!(cfg as { correo_envio_habilitado?: boolean } | null)?.correo_envio_habilitado) {
    throw new Falla(`El envío de correo de ${unidad} está deshabilitado (Catálogo › Correos): falta conectar la cuenta ${remitente || "de la compañía"}.`);
  }
  const para = listaCorreos(body.para), cc = listaCorreos(body.cc), cco = listaCorreos(body.cco);
  const malos = [...para, ...cc, ...cco].filter((c) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
  if (!para.length) throw new Falla("Falta al menos un destinatario en Para.");
  if (malos.length) throw new Falla(`Correo(s) con formato inválido: ${malos.join(", ")}`);
  const asunto = String(body.asunto || "").trim() || "(sin asunto)";
  const limite = "mix_" + crypto.randomUUID().replace(/-/g, "");
  const lineas = [
    ...(remitente ? [`From: ${remitente}`] : []),
    `To: ${para.join(", ")}`,
    ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
    ...(cco.length ? [`Bcc: ${cco.join(", ")}`] : []),
    `Subject: ${encabezado(asunto)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${limite}"`,
    "",
    `--${limite}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    partir76(b64Utf8(String(body.html || ""))),
  ];
  if (body.adjunto?.base64) {
    const nom = limpiarNombre(body.adjunto.nombre || "adjunto");
    lineas.push(
      `--${limite}`,
      `Content-Type: ${body.adjunto.mime || "application/octet-stream"}; name="${encabezado(nom)}"`,
      `Content-Disposition: attachment; filename="${encabezado(nom)}"`,
      "Content-Transfer-Encoding: base64",
      "",
      partir76(body.adjunto.base64.replace(/\s+/g, "")),
    );
  }
  lineas.push(`--${limite}--`, "");
  const raw = b64Utf8(lineas.join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const tk = await tokenDe(unidad);
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = d?.error?.message || `Error ${r.status}`;
    throw new Falla(/insufficient|scope/i.test(msg)
      ? `La cuenta de Google conectada para ${unidad} no tiene permiso para enviar correo (gmail.send). Hay que volver a autorizarla con ese permiso.`
      : `Gmail: ${msg}`);
  }
  await sb.from("correos_enviados").insert({
    unidad, tipo: body.tipo || "programacion_pagos", referencia_id: body.referencia_id || null,
    para: para.join(", "), cc: cc.join(", ") || null, cco: cco.join(", ") || null, asunto, gmail_id: d.id || null,
  });
  return { ok: true, id: d.id };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const auth = req.headers.get("Authorization") || "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "Inicia sesión para usar esta función." }, 401);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Cuerpo inválido" }, 400); }
  try {
    switch (body.accion) {
      case "sincronizar": return json(await sincronizar(sb, body.transaccion_id!));
      case "ligar": return json(await ligar(sb, body.transaccion_id!, body.carpeta || "", body.copiar !== false, body.copiar === false ? "escaneo" : "ligada"));
      case "meses": return json(await meses(sb, body.unidad || ""));
      case "listar": return json(await listar(sb, body.unidad || "", body.carpeta || undefined));
      case "buscar": return json(await buscar(sb, body.unidad || "", body.texto || ""));
      case "descargar": return json(await descargar(sb, body.unidad || "", body.archivo || ""));
      case "abrir_adjunto": return json(await abrirAdjunto(sb, body.adjunto_id || ""));
      case "subir": return json(await subir(sb, body.unidad || "", body.carpeta || "", body.nombre || "", body.mime || "", body.contenido_base64 || ""));
      case "carpeta_dia": return json(await carpetaDia(sb, body.unidad || "", body.fecha || ""));
      case "enviar_correo": await verificarPuedeEnviar(sb, u.user.email || ""); return json(await enviarCorreo(sb, body));
      case "escanear_mes": return json(await escanearMes(sb, body.unidad || "", body.mes_id || ""));
      case "escanear_carpeta": return json(await escanearCarpeta(sb, body.unidad || "", body.carpeta || ""));
      case "candidatas": return json(await candidatas(sb, body.transaccion_id!));
      case "subir_pendientes": {
        // Tras adjuntar: si la transacción ya tiene carpeta, lo del búfer sube de una vez; si no, espera.
        const { data: liga } = await sb.from("drive_prog_carpetas").select("transaccion_id").eq("transaccion_id", body.transaccion_id).maybeSingle();
        if (!liga) return json({ ok: true, sin_carpeta: true });
        return json(await sincronizar(sb, body.transaccion_id!, true));
      }
      case "sincronizar_varias": {
        // Para el Reporte con Folio: una por una; las que no se pueden se reportan sin detener las demás.
        const res = [];
        for (const id of (body.transaccion_ids || []).slice(0, 150)) {
          try { res.push(await sincronizar(sb, id)); }
          catch (e) { res.push({ ok: false, transaccion_id: id, error: (e as Error).message }); }
        }
        return json({ ok: true, resultados: res });
      }
      default: return json({ error: "Acción desconocida" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message }, e instanceof Falla ? 400 : 500);
  }
});
