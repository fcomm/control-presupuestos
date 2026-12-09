/* v3.53.0 — Carpetas de Programaciones de Pago en Google Drive.
   La app no habla con Google directamente: llama a la función de Supabase
   "drive-programaciones", que arma la ruta
     raíz / [AAAA desde 2027] / MM-MES / DDMMAA / Región / 00000-PROVEEDOR / Concepto
   crea lo que falte, liga la carpeta a la transacción y copia sus archivos.
   Por ahora solo las compañías con raíz configurada (OSB, piloto). */
import { useState, useEffect } from "react";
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
