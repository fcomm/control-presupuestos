/* v3.59.0 — Enviar por correo una Programación de Pagos ya enviada (Archivo ›
   Programaciones de Pago). El correo sale de la cuenta de Google conectada a la
   compañía (Gmail), por la función drive-programaciones:
     Hola <nombre>:  /  <mensaje>  /  Soportes + liga a la carpeta del día en Drive
     RESUMEN — LO QUE SE VA A PAGAR  (región · moneda · n pagos · importe)  /  TOTAL
   y adjunta el Excel de esa revisión, armado con su fotografía. */
import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { T } from "../base/tema";
import { Button, TextInput, Modal, Field } from "../base/ui";
import { invocarDrive } from "./CarpetaDrive";

const MESES_LARGO = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const fmt = (v) => `$${(Number(v) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const escHtml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const monedaDe = (r) => ((r.moneda || "MXP") === "USD" ? "USD" : "MXP");

/* Resumen por región (grupo de la zona) y moneda, en el orden de las regiones. */
export function resumenProgramacion(filas, gruposZona = {}) {
  const regionDe = (z) => gruposZona[String(z || "").trim().toLowerCase()] || z || "Sin región";
  const m = new Map();
  filas.forEach((f) => {
    const k = `${regionDe(f.zona)}|${monedaDe(f)}`;
    const x = m.get(k) || { region: regionDe(f.zona), moneda: monedaDe(f), n: 0, total: 0 };
    x.n++; x.total += Number(f.importe) || 0; m.set(k, x);
  });
  const lineas = [...m.values()].sort((a, b) => a.region.localeCompare(b.region) || a.moneda.localeCompare(b.moneda));
  const totales = {};
  lineas.forEach((l) => { totales[l.moneda] = (totales[l.moneda] || 0) + l.total; });
  return { lineas, totales, regionDe };
}

function htmlCorreo({ saludo, mensaje, liga, resumen }) {
  const parrafo = escHtml(mensaje).replace(/\n/g, "<br>");
  const filas = resumen.lineas.map((l) =>
    `<tr><td style="padding:4px 12px">${escHtml(l.region)} &nbsp;·&nbsp; ${l.moneda} &nbsp;·&nbsp; ${l.n} pago(s) &nbsp;·&nbsp; ${fmt(l.total)}</td></tr>`).join("");
  const tot = Object.entries(resumen.totales).map(([mon, v]) =>
    `<tr><td style="padding:6px 12px;font-weight:bold">TOTAL ${mon}: ${fmt(v)}</td></tr>`).join("");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">
<p style="margin:0 0 14px">${saludo ? `Hola ${escHtml(saludo)}:<br>` : ""}${parrafo}</p>
${liga ? `<p style="margin:0 0 18px">Soportes<br><a href="${escHtml(liga)}">${escHtml(liga)}</a></p>` : ""}
<table cellspacing="0" cellpadding="0" style="background:#eceef1;border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:14px">
<tr><td style="padding:8px 12px;font-weight:bold">RESUMEN — LO QUE SE VA A PAGAR</td></tr>
${filas}
${tot}
</table>
</div>`;
}

/* v3.61.0: solo las cuentas remitentes (Catálogo › Correos) pueden enviar.
   Se consulta una vez por sesión; la función lo vuelve a validar al enviar. */
let puedePromesa = null;
export function puedeEnviarCorreos() {
  if (!puedePromesa) {
    puedePromesa = (async () => {
      const { data: u } = await supabase.auth.getUser();
      const email = String(u?.user?.email || "").toLowerCase();
      const { data } = await supabase.from("solicitudes_parametros").select("correo_remitente");
      return !!email && (data || []).some((r) => String(r.correo_remitente || "").trim().toLowerCase() === email);
    })().catch(() => { puedePromesa = null; return false; });
  }
  return puedePromesa;
}

/* v3.138.0: el detalle guardado de un envío no trae el No. SAE del proveedor: se completa al leerlo
   desde la transacción → proveedor (así sale también en los envíos anteriores). */
export async function conNoSaeDetalle(filas = []) {
  const ids = [...new Set(filas.map((f) => f.transaccion_id).filter(Boolean))];
  if (!ids.length) return filas;
  const provDeTx = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("transacciones").select("id, proveedor_id").in("id", ids.slice(i, i + 200));
    (data || []).forEach((t) => provDeTx.set(String(t.id), t.proveedor_id));
  }
  const provIds = [...new Set([...provDeTx.values()].filter(Boolean))];
  const saeDe = new Map();
  for (let i = 0; i < provIds.length; i += 200) {
    const { data } = await supabase.from("proveedores").select("id, id_sae").in("id", provIds.slice(i, i + 200));
    (data || []).forEach((p) => saeDe.set(p.id, String(p.id_sae || "").replace(/^["'\s]+|["'\s]+$/g, "")));
  }
  return filas.map((f) => ({ ...f, no_sae: f.no_sae || saeDe.get(provDeTx.get(String(f.transaccion_id))) || "" }));
}

/* Excel de la revisión, agrupado por región y moneda con subtotales. */
async function excelProgramacion({ unidad, envio, filas, resumen }) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`${unidad} R${envio.revision}`.slice(0, 31));
  const COLS = [
    { k: "folio", h: "Folio", w: 16 }, { k: "no_sae", h: "No. SAE", w: 10 }, { k: "proveedor", h: "Proveedor", w: 34, izq: true },
    { k: "concepto", h: "Concepto", w: 44, izq: true }, { k: "zona", h: "Zona", w: 14 },
    { k: "forma_pago", h: "Forma de pago", w: 14 }, { k: "banco", h: "Banco", w: 16 },
    { k: "clabe", h: "CLABE", w: 21 }, { k: "numero_cuenta", h: "Cuenta", w: 15 },
    { k: "folio_factura", h: "Folio factura", w: 14 }, { k: "importe", h: "Importe", w: 15, money: true },
    { k: "moneda", h: "Moneda", w: 9 },
  ];
  ws.columns = COLS.map((c) => ({ width: c.w }));
  const n = COLS.length;
  const encab = ws.addRow(["RESUMEN — LO QUE SE VA A PAGAR"]); encab.font = { bold: true };
  resumen.lineas.forEach((l) => ws.addRow([`${l.region}  ·  ${l.moneda}  ·  ${l.n} pago(s)  ·  ${fmt(l.total)}`]));
  Object.entries(resumen.totales).forEach(([m, v]) => { const r = ws.addRow([`TOTAL ${m}: ${fmt(v)}`]); r.font = { bold: true }; });
  ws.addRow([]);
  const tit = ws.addRow([`Solicitud de Pagos del día ${envio.fecha_pago}  ·  Compañía ${unidad}  ·  R${envio.revision}`]);
  tit.font = { bold: true, size: 13 }; ws.mergeCells(tit.number, 1, tit.number, n);
  const hr = ws.addRow(COLS.map((c) => c.h));
  hr.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3E5C76" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  const fila0 = hr.number;
  resumen.lineas.forEach((l) => {
    const g = ws.addRow([`${l.region}  ·  ${l.moneda}`]);
    g.font = { bold: true }; ws.mergeCells(g.number, 1, g.number, n);
    g.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFECEEF1" } };
    filas.filter((f) => resumen.regionDe(f.zona) === l.region && monedaDe(f) === l.moneda).forEach((f) => {
      const r = ws.addRow(COLS.map((c) => (c.money ? Number(f[c.k]) || 0 : f[c.k] ?? "")));
      COLS.forEach((c, i) => {
        const cell = r.getCell(i + 1);
        cell.alignment = { horizontal: c.money ? "right" : c.izq ? "left" : "center", vertical: "top", wrapText: !!c.izq };
        if (c.money) cell.numFmt = '"$"#,##0.00';
      });
    });
    const s = ws.addRow([...Array(n - 3).fill(""), `Subtotal ${l.region} ${l.moneda}`, l.total, l.moneda]);
    s.font = { bold: true }; s.getCell(n - 1).numFmt = '"$"#,##0.00';
  });
  ws.views = [{ state: "frozen", ySplit: fila0 }];
  const buf = await wb.xlsx.writeBuffer();
  let bin = ""; const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const [a, m, d] = String(envio.fecha_pago).split("-");
  return {
    nombre: `Programacion Pagos-${unidad}-${d}${m}${a.slice(2)}-R${envio.revision}.xlsx`,
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    base64: btoa(bin),
  };
}

export function CorreoProgramacionModal({ unidad, envio, gruposZona = {}, onClose, onEnviado }) {
  const [a, m, d] = String(envio.fecha_pago).split("-");
  /* v3.60.0: destinatarios, saludo y remitente vienen de Catálogo › Correos
     (por compañía). Se pueden ajustar para este envío sin cambiar el catálogo. */
  const [config, setConfig] = useState(null);
  const [para, setPara] = useState("");
  const [cc, setCc] = useState("");
  const [cco, setCco] = useState("");
  const [saludo, setSaludo] = useState("");
  const [mensaje, setMensaje] = useState("Envío la relación de los pagos");
  const [asunto, setAsunto] = useState(`Programación de pagos ${d} ${MESES_LARGO[Number(m) - 1]}${envio.revision ? ` (R${envio.revision})` : ""}`);
  const [liga, setLiga] = useState("");
  const [buscandoLiga, setBuscandoLiga] = useState(true);
  const [adjuntar, setAdjuntar] = useState(true);
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null);

  useEffect(() => {
    let vivo = true;
    supabase.from("solicitudes_parametros")
      .select("correo_remitente, correo_envio_habilitado, correo_prog_para, correo_prog_cc, correo_prog_cco, correo_prog_saludo")
      .eq("unidad", unidad).maybeSingle()
      .then(({ data }) => {
        if (!vivo) return;
        const c = data || {};
        setConfig(c);
        setPara(c.correo_prog_para || ""); setCc(c.correo_prog_cc || ""); setCco(c.correo_prog_cco || ""); setSaludo(c.correo_prog_saludo || "");
      });
    supabase.from("envios_pagos_detalle").select("*").eq("envio_id", String(envio.id))
      .then(async ({ data, error: e }) => {
        const conSae = await conNoSaeDetalle(data || []).catch(() => data || []);
        if (vivo) { if (e) setError(e.message); setFilas(conSae); }
      });
    invocarDrive({ accion: "carpeta_dia", unidad, fecha: envio.fecha_pago })
      .then((r) => { if (vivo) setLiga(r.carpeta?.url || ""); })
      .catch(() => {})
      .finally(() => { if (vivo) setBuscandoLiga(false); });
    return () => { vivo = false; };
  }, [envio.id]);

  const resumen = filas ? resumenProgramacion(filas, gruposZona) : null;
  const html = resumen ? htmlCorreo({ saludo: saludo.trim(), mensaje, liga: liga.trim(), resumen }) : "";

  const enviar = async () => {
    setError(""); setEnviando(true);
    try {
      if (!filas?.length) throw new Error("Esta revisión no tiene detalle guardado.");
      const adjunto = adjuntar ? await excelProgramacion({ unidad, envio, filas, resumen }) : null;
      const r = await invocarDrive({ accion: "enviar_correo", unidad, para, cc, cco, asunto, html, adjunto, referencia_id: String(envio.id), tipo: "programacion_pagos" });
      setListo(r); onEnviado?.();
    } catch (e) { setError(e.message || String(e)); }
    finally { setEnviando(false); }
  };

  return (
    <Modal title={`Enviar por correo — Programación ${unidad} ${envio.fecha_pago} R${envio.revision}`}
      subtitle={config?.correo_remitente ? `De: ${config.correo_remitente}. Destinatarios de Catálogo › Correos; puedes ajustarlos solo para este envío.` : "Destinatarios de Catálogo › Correos."}
      onClose={onClose} width={980} cerrarAlHacerClicFuera={false}>
      {listo ? (
        <div style={{ padding: "10px 0" }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>✓ Correo enviado</div>
          <div style={{ fontSize: 12.5, color: T.textDim }}>Para: {para}{cc ? ` · CC: ${cc}` : ""}{cco ? ` · CCO: ${cco}` : ""}</div>
          <div style={{ marginTop: 14 }}><Button onClick={onClose}>Cerrar</Button></div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(280px, 1fr) minmax(320px, 1.2fr)", gap: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Field label="Para"><TextInput value={para} onChange={(e) => setPara(e.target.value)} placeholder="correo@empresa.com, otro@empresa.com" /></Field>
            <Field label="CC"><TextInput value={cc} onChange={(e) => setCc(e.target.value)} /></Field>
            <Field label="CCO"><TextInput value={cco} onChange={(e) => setCco(e.target.value)} /></Field>
            <Field label="Asunto"><TextInput value={asunto} onChange={(e) => setAsunto(e.target.value)} /></Field>
            <Field label="Saludo (Hola …:)"><TextInput value={saludo} onChange={(e) => setSaludo(e.target.value)} placeholder="Mar" /></Field>
            <Field label="Mensaje">
              <textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={3}
                style={{ width: "100%", boxSizing: "border-box", padding: 8, borderRadius: 6, border: `1px solid ${T.border}`, background: T.panel, color: T.text, fontFamily: "inherit", fontSize: 13, resize: "vertical" }} />
            </Field>
            <Field label="Soportes (liga a Drive)">
              <TextInput value={liga} onChange={(e) => setLiga(e.target.value)} placeholder={buscandoLiga ? "Buscando la carpeta del día…" : "Pega la liga de la carpeta (opcional)"} />
            </Field>
            {!buscandoLiga && !liga && (
              <div style={{ fontSize: 11, color: T.amberDim }}>No encontré la carpeta de ese día en Programaciones de Pago; pega la liga o déjala vacía.</div>
            )}
            <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={adjuntar} onChange={(e) => setAdjuntar(e.target.checked)} />
              Adjuntar el Excel de la programación (R{envio.revision})
            </label>
            {config && !config.correo_envio_habilitado && (
              <div style={{ fontSize: 12, color: T.amberDim, lineHeight: 1.5 }}>
                El envío de correo de {unidad} está deshabilitado: falta conectar la cuenta {config.correo_remitente || "de la compañía"}.
                Se habilita en Catálogo › Correos cuando esté configurada.
              </div>
            )}
            {error && <div style={{ color: T.red, fontSize: 12 }}>{error}</div>}
            <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
              <Button onClick={enviar} disabled={enviando || !filas?.length || !para.trim() || !config?.correo_envio_habilitado}>{enviando ? "Enviando…" : "Enviar correo"}</Button>
              <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: T.textFaint, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Vista previa</div>
            <div style={{ background: "#fff", color: "#222", borderRadius: 8, border: `1px solid ${T.border}`, padding: 16, minHeight: 200 }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4, color: "#111" }}>{asunto}</div>
              <div style={{ fontSize: 12, color: "#666", marginBottom: 12 }}>
                {config?.correo_remitente ? <>De: {config.correo_remitente}<br /></> : null}Para: {para || "—"}{cc ? ` · CC: ${cc}` : ""}
              </div>
              {!filas ? <div style={{ color: "#888", fontSize: 13 }}>Cargando…</div>
                : !filas.length ? <div style={{ color: "#a33", fontSize: 13 }}>Esta revisión no tiene detalle guardado: no se puede armar el resumen.</div>
                  : <div dangerouslySetInnerHTML={{ __html: html }} />}
              {adjuntar && filas?.length > 0 && (
                <div style={{ marginTop: 14, fontSize: 12, color: "#555" }}>📎 Programacion Pagos-{unidad}-{d}{m}{a.slice(2)}-R{envio.revision}.xlsx</div>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}


/* v3.60.0 — Catálogo › Correos: remitente y destinatarios por compañía. */
export function CorreosConfigPanel({ unidad, esAdmin = false }) {
  const vacio = { correo_remitente: "", correo_envio_habilitado: false, correo_prog_para: "", correo_prog_cc: "", correo_prog_cco: "", correo_prog_saludo: "" };
  const [form, setForm] = useState(vacio);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null);
  useEffect(() => {
    let vivo = true;
    setCargando(true); setAviso(null);
    supabase.from("solicitudes_parametros").select(Object.keys(vacio).join(", ")).eq("unidad", unidad).maybeSingle()
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) setAviso({ tono: "red", texto: error.message });
        const d = data || {};
        setForm(Object.fromEntries(Object.keys(vacio).map((k) => [k, k === "correo_envio_habilitado" ? !!d[k] : (d[k] || "")])));
        setCargando(false);
      });
    return () => { vivo = false; };
  }, [unidad]);

  const lista = (v) => String(v || "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  const malo = (v) => lista(v).find((c) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
  const guardar = async () => {
    const errores = ["correo_remitente", "correo_prog_para", "correo_prog_cc", "correo_prog_cco"].map((k) => malo(form[k])).filter(Boolean);
    if (errores.length) { setAviso({ tono: "red", texto: `No parece(n) correo(s) válido(s): ${errores.join(", ")}` }); return; }
    setGuardando(true); setAviso(null);
    const norm = (v) => lista(v).join(", ") || null;
    const fila = {
      unidad,
      correo_remitente: lista(form.correo_remitente)[0] || null,
      correo_envio_habilitado: !!form.correo_envio_habilitado,
      correo_prog_para: norm(form.correo_prog_para), correo_prog_cc: norm(form.correo_prog_cc), correo_prog_cco: norm(form.correo_prog_cco),
      correo_prog_saludo: String(form.correo_prog_saludo || "").trim() || null,
    };
    const { error } = await supabase.from("solicitudes_parametros").upsert(fila, { onConflict: "unidad" });
    setGuardando(false);
    setAviso(error ? { tono: "red", texto: error.message } : { tono: "ok", texto: "Guardado." });
  };
  if (cargando) return <div style={{ fontSize: 12.5, color: T.textFaint, padding: 12 }}>Cargando…</div>;
  const campo = (k, label, ph) => (
    <Field label={label}>
      <TextInput value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={ph} />
      {form[k] && malo(form[k]) && <span style={{ fontSize: 10.5, color: T.red, marginTop: 3 }}>"{malo(form[k])}" no parece un correo válido</span>}
    </Field>
  );
  return (
    <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, maxWidth: 820 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <div style={{ fontSize: 15, fontWeight: 700, flex: 1 }}>Correos — {unidad}</div>
        <Button onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</Button>
      </div>
      <div style={{ fontSize: 12, color: T.textDim, marginBottom: 14, lineHeight: 1.5 }}>
        Desde qué cuenta salen los correos de {unidad} y a quién se manda la Programación de Pagos.
        Varios correos se separan con coma.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        {campo("correo_remitente", "Remitente (cuenta de Google de la compañía)", "francisco.munoz@empresa.com")}
        <Field label="Envío de correo">
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, minHeight: 34, opacity: esAdmin ? 1 : 0.7 }}>
            <input type="checkbox" checked={!!form.correo_envio_habilitado} disabled={!esAdmin}
              onChange={(e) => setForm({ ...form, correo_envio_habilitado: e.target.checked })} />
            {form.correo_envio_habilitado ? "Habilitado" : "Deshabilitado (falta conectar la cuenta)"}
          </label>
        </Field>
      </div>
      <div style={{ fontSize: 12.5, fontWeight: 700, margin: "18px 0 8px" }}>Programación de Pagos</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        {campo("correo_prog_para", "Para", "pagos@empresa.com")}
        {campo("correo_prog_cc", "CC", "")}
        {campo("correo_prog_cco", "CCO", "")}
        <Field label="Saludo (Hola …:)">
          <TextInput value={form.correo_prog_saludo} onChange={(e) => setForm({ ...form, correo_prog_saludo: e.target.value })} placeholder="Mar" />
        </Field>
      </div>
      {aviso && <div style={{ fontSize: 12, marginTop: 12, color: aviso.tono === "red" ? T.red : T.textDim }}>{aviso.texto}</div>}
      <div style={{ fontSize: 11, color: T.textFaint, marginTop: 12, lineHeight: 1.5 }}>
        Habilitar el envío solo sirve si la cuenta del remitente ya está conectada a la app (secreto GOOGLE_REFRESH_TOKEN_{unidad} en Supabase). Solo un administrador puede cambiarlo.
      </div>
    </div>
  );
}
