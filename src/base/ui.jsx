/* Base común de Control de Presupuestos (v3.52.0, etapa 1 del reacomodo).
   Se movió tal cual desde App.jsx; App.jsx y los módulos lo importan de aquí. */
import { useState, useRef, useEffect } from "react";
import { T } from "./tema";
import { useClickOutside, OPCIONES_POR_PAGINA } from "./hooks";

/* ----------------------------------------------------------------------
   SMALL UI PRIMITIVES
---------------------------------------------------------------------- */
export function Field({ label, children, style }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: T.textDim, minWidth: 0, ...style }}>
      <span style={{ textTransform: "uppercase", letterSpacing: "0.06em", fontSize: 10.5 }}>{label}</span>
      {children}
    </label>
  );
}

export const inputStyle = {
  background: T.panelAlt,
  border: `1px solid ${T.border}`,
  borderRadius: 6,
  color: T.text,
  padding: "8px 10px",
  fontSize: 13,
  fontFamily: T.fontUI,
  outline: "none",
  width: "100%",
  boxSizing: "border-box",
  minWidth: 0,
};

/* ----------------------------------------------------------------------
   CAMPO DE FECHA
---------------------------------------------------------------------- */

/**
 * Acepta la fecha tecleada corta y la normaliza.
 *
 *   150926    -> 2026-09-15      (dd mm aa)
 *   15092026  -> 2026-09-15      (dd mm aaaa)
 *   1509      -> 15 de sept. del año en curso
 *   15        -> día 15 del mes y año en curso
 *   15/09/26, 15-09-2026, 15.09.26 -> lo mismo; los separadores se ignoran
 *
 * Devuelve el ISO que espera la base, "" si el campo se vació, o null si lo
 * tecleado no es una fecha real — 310926 no pasa, porque septiembre no tiene
 * 31 días, y eso hay que distinguirlo de un campo vacío.
 *
 * El año de dos dígitos se resuelve 00-79 como 2000-2079 y 80-99 como
 * 1980-1999: un contrato puede referirse a una escritura de los noventa,
 * pero no a una fecha del 2085.
 */
export function parsearFechaCorta(txt) {
  const s = String(txt ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;          // ya viene en ISO

  const hoy = new Date();
  let dia, mes, anio;

  /* Con separadores se respetan las partes tal cual: quien escribe "15/9/26"
     omite el cero a propósito, y al quitar los separadores quedarían cinco
     dígitos que no encajan en ningún patrón. */
  const conSep = /^(\d{1,2})[\/\-. ](\d{1,2})(?:[\/\-. ](\d{2,4}))?$/.exec(s);
  const d = s.replace(/\D/g, "");

  if (conSep) {
    dia = conSep[1]; mes = conSep[2]; anio = conSep[3] || String(hoy.getFullYear());
  }
  else if (d.length === 8)      { dia = d.slice(0, 2); mes = d.slice(2, 4); anio = d.slice(4, 8); }
  else if (d.length === 6) { dia = d.slice(0, 2); mes = d.slice(2, 4); anio = d.slice(4, 6); }
  else if (d.length === 4) { dia = d.slice(0, 2); mes = d.slice(2, 4); anio = String(hoy.getFullYear()); }
  else if (d.length === 2) { dia = d; mes = String(hoy.getMonth() + 1); anio = String(hoy.getFullYear()); }
  else if (d.length === 1) { dia = d; mes = String(hoy.getMonth() + 1); anio = String(hoy.getFullYear()); }
  else return null;

  if (anio.length === 2) anio = (Number(anio) <= 79 ? "20" : "19") + anio;

  const nd = Number(dia), nm = Number(mes), na = Number(anio);
  if (!nd || !nm || nm > 12) return null;
  // Se construye la fecha y se comprueba que no haya rodado de mes: el 31 de
  // septiembre se convertiría en 1 de octubre sin que nadie se entere.
  const f = new Date(na, nm - 1, nd);
  if (f.getFullYear() !== na || f.getMonth() !== nm - 1 || f.getDate() !== nd) return null;

  return `${anio}-${String(nm).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}

export const isoAMostrar = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

/**
 * El campo nativo `type="date"` obliga a teclear día, mes y año por
 * separado. Este acepta la cadena corta y deja el calendario a un clic, para
 * quien prefiera elegir.
 *
 * Mantiene el mismo contrato que el input nativo —`value` en ISO y un
 * onChange con `e.target.value` en ISO— para que los puntos de uso no
 * cambien.
 */
export function FechaInput({ value, onChange, style, disabled, ...rest }) {
  const [texto, setTexto] = useState(() => isoAMostrar(value));
  const [editando, setEditando] = useState(false);
  const [malo, setMalo] = useState(false);
  const refPicker = useRef(null);

  // Mientras se teclea no se pisa lo escrito; fuera de foco manda el valor.
  useEffect(() => { if (!editando) { setTexto(isoAMostrar(value)); setMalo(false); } }, [value, editando]);

  const confirmar = () => {
    setEditando(false);
    const iso = parsearFechaCorta(texto);
    if (iso === null) { setMalo(true); return; }     // se deja lo tecleado para corregir
    setMalo(false);
    setTexto(isoAMostrar(iso));
    if (iso !== (value || "")) onChange?.({ target: { value: iso } });
  };

  const hayPicker = typeof HTMLInputElement !== "undefined" &&
    typeof HTMLInputElement.prototype.showPicker === "function";

  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        disabled={disabled}
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setEditando(true); setMalo(false); }}
        onFocus={() => setEditando(true)}
        onBlur={confirmar}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); confirmar(); }
          if (e.key === "Escape") { setEditando(false); setTexto(isoAMostrar(value)); setMalo(false); }
        }}
        style={{
          ...inputStyle,
          ...(style || {}),
          paddingRight: hayPicker ? 30 : undefined,
          borderColor: malo ? T.red : (style || {}).borderColor,
          width: "100%",
        }}
      />
      {hayPicker && !disabled && (
        <>
          <button
            type="button"
            title="Abrir calendario"
            onClick={() => refPicker.current?.showPicker?.()}
            style={{
              position: "absolute", right: 6, background: "transparent", border: "none",
              cursor: "pointer", padding: 2, lineHeight: 1, fontSize: 13, color: T.textFaint,
            }}
          >▦</button>
          <input
            ref={refPicker}
            type="date"
            value={value || ""}
            onChange={(e) => { setMalo(false); onChange?.(e); }}
            tabIndex={-1}
            aria-hidden="true"
            style={{ position: "absolute", right: 6, width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
          />
        </>
      )}
    </div>
  );
}

/* Todo type="date" de la app pasa por aquí, así que la captura corta queda
   disponible en los 18 campos sin tocar un solo punto de uso. */
/* Convierte lo que se pega en un campo numérico a un número limpio:
   " $85,256.00 " → "85256.00", "USD 1,200.50" → "1200.50", "35.5 %" → "35.5",
   "(1,234.00)" → "-1234.00" (negativo contable). La coma se toma como
   separador de miles, como se escribe en México. Devuelve null si lo pegado
   no es un número (así no se borra lo que había en el campo). */
export function limpiarNumeroPegado(texto) {
  let t = String(texto ?? "").replace(/[\s\u00A0]+/g, "");
  if (!t) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(t)) { negativo = true; t = t.slice(1, -1); }
  t = t.replace(/^(MXN|MXP|USD|US)?\$?/i, "").replace(/(MXN|MXP|USD|M\.N\.|%)$/i, "").replace(/\$/g, "").replace(/,/g, "");
  if (t.startsWith("-")) { negativo = !negativo; t = t.slice(1); }
  if (!/^\d*\.?\d+$/.test(t) && !/^\d+\.$/.test(t)) return null;
  return (negativo ? "-" : "") + t.replace(/\.$/, "");
}

export function TextInput(props) {
  if (props.type === "date") {
    const { type, ...resto } = props;
    return <FechaInput {...resto} />;
  }
  /* Campos numéricos (importes, %, tipo de cambio…): el navegador no acepta
     pegar "$85,256.00" ni " 85256 " y deja el campo vacío. Aquí se limpia lo
     pegado ($, comas, espacios, MXN/USD, %) y se entrega ya como número, por
     el mismo onChange que usa cada formulario. Vale para todos los diálogos. */
  if (props.type === "number" && props.onChange) {
    const { onPaste, ...resto } = props;
    return (
      <input {...resto} style={{ ...inputStyle, ...(props.style || {}) }}
        onPaste={(e) => {
          onPaste?.(e);
          if (e.defaultPrevented) return;
          const texto = e.clipboardData?.getData("text") ?? "";
          const limpio = limpiarNumeroPegado(texto);
          if (limpio === null || limpio === texto) return; // número normal: que lo pegue el navegador
          e.preventDefault();
          const input = e.currentTarget;
          // Se fija el valor en el campo y se avisa a React como si se hubiera tecleado.
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
          setter.call(input, limpio);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }} />
    );
  }
  return <input {...props} style={{ ...inputStyle, ...(props.style || {}) }} />;
}

export function Select(props) {
  return <select {...props} style={{ ...inputStyle, ...(props.style || {}) }} />;
}

export function Button({ children, variant = "primary", style, ...rest }) {
  const styles = {
    primary: { background: T.accent, color: T.onAccent, border: `1px solid ${T.accent}` },
    ghost: { background: "transparent", color: T.textDim, border: `1px solid ${T.border}` },
    danger: { background: "transparent", color: T.red, border: `1px solid ${T.red}44` },
  };
  return (
    <button
      {...rest}
      style={{
        ...styles[variant],
        borderRadius: 6,
        padding: "8px 14px",
        fontSize: 12.5,
        fontWeight: 600,
        cursor: "pointer",
        fontFamily: T.fontUI,
        letterSpacing: "0.01em",
        ...style,
      }}
    >
      {children}
    </button>
  );
}

export function IconButton({ icon, label, tone = T.textDim, ...rest }) {
  return (
    <button
      {...rest}
      title={label}
      aria-label={label}
      style={{
        width: 28, height: 28, borderRadius: 6, cursor: "pointer",
        background: "transparent", border: `1px solid ${tone}55`, color: tone,
        fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", padding: 0,
        flexShrink: 0,
      }}
    >
      {icon}
    </button>
  );
}

export function Pill({ children, tone = "dim" }) {
  const tones = {
    dim: { color: T.textDim, background: T.panelAlt, border: `1px solid ${T.border}` },
    accent: { color: T.accentDim, background: T.accentBg, border: `1px solid ${T.accent}55` },
    amber: { color: T.amberDim, background: `${T.amber}1A`, border: `1px solid ${T.amberDim}` },
    teal: { color: T.teal, background: `${T.teal}1A`, border: `1px solid ${T.teal}55` },
    red: { color: T.red, background: `${T.red}1A`, border: `1px solid ${T.red}55` },
  };
  return (
    <span style={{
      ...tones[tone], padding: "2px 8px", borderRadius: 999, fontSize: 10.5,
      fontFamily: T.fontMono, letterSpacing: "0.02em", whiteSpace: "nowrap",
    }}>
      {children}
    </span>
  );
}

export function KpiCard({ label, value, accent = T.text }) {
  return (
    <div style={{ ...panelStyle, padding: "14px 20px", minWidth: 160 }}>
      <div style={{ fontSize: 10.5, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
      <div style={{ fontSize: 21, fontFamily: T.fontMono, color: accent, marginTop: 4, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

export function Panel({ title, subtitle, children, right }) {
  return (
    <div style={panelStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11, color: T.textFaint, marginTop: 2 }}>{subtitle}</div>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

// Barra de avisos fija en la parte inferior del navegador — se queda visible
// aunque se haga scroll. `avisos` = [{ tone, texto }].
export function AvisosFlotantes({ avisos }) {
  const activos = avisos.filter((a) => a.texto);
  if (!activos.length) return null;
  const toneColor = { amber: T.amberDim, red: T.red, accent: T.accent, teal: T.teal };
  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 900,
      background: T.panel, borderTop: `3px solid ${toneColor[activos[0].tone] || T.amberDim}`,
      boxShadow: "0 -6px 18px rgba(35,42,49,0.14)", padding: "10px 20px",
      display: "flex", flexDirection: "column", gap: 4, maxHeight: 140, overflowY: "auto",
    }}>
      {activos.map((a, i) => (
        <div key={i} style={{ fontSize: 11.5, color: toneColor[a.tone] || T.amberDim }}>
          {a.texto}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body }) {
  return (
    <div style={{ ...panelStyle, textAlign: "center", padding: "48px 24px" }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 12.5, color: T.textDim, maxWidth: 420, margin: "0 auto" }}>{body}</div>
    </div>
  );
}

/* Hacia dónde abrir un menú desplegable para que quepa en la ventana. Por
   omisión se alinea al borde derecho del botón; si así se saldría por la
   izquierda (botón cerca del borde izquierdo), se alinea al izquierdo. */
export function anclaMenu(el, ancho = 260) {
  if (!el) return { right: 0 };
  const r = el.getBoundingClientRect();
  return r.right - ancho < 8 ? { left: 0 } : { right: 0 };
}

// Botón "Columnas" con un panel de checkboxes para mostrar/ocultar cada una.
export function ColumnVisibilityControl({ columns, hidden, onToggle, onShowAll, etiqueta = "Columnas" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false));
  const ocultas = columns.filter((c) => hidden.has(c.key)).length;
  const [ancla, setAncla] = useState({ right: 0 });

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <Button variant={ocultas ? "primary" : "ghost"} onClick={() => { setAncla(anclaMenu(ref.current)); setOpen((o) => !o); }}>
        {etiqueta}{ocultas ? ` (${columns.length - ocultas}/${columns.length})` : ""}
      </Button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", ...ancla, zIndex: 50,
          background: T.panel, border: `1px solid ${T.border}`, borderRadius: 8,
          padding: 14, minWidth: 220, maxHeight: 360, overflowY: "auto",
          boxShadow: "0 8px 24px rgba(35,42,49,0.14)",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{etiqueta === "Columnas" ? "Columnas visibles" : etiqueta}</span>
            {ocultas > 0 && (
              <button
                type="button"
                onClick={onShowAll}
                style={{ background: "none", border: "none", color: T.accent, fontSize: 11, cursor: "pointer", padding: 0 }}
              >
                Mostrar todas
              </button>
            )}
          </div>
          {columns.map((c) => (
            <label key={c.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 12.5, color: T.text, cursor: "pointer" }}>
              {/* Las columnas fijas se muestran marcadas y deshabilitadas: se ve
                  que están, y se ve que no son opcionales. */}
              <input type="checkbox" checked={!hidden.has(c.key)} disabled={c.fija} onChange={() => onToggle(c.key)} />
              {/* Las columnas de la tabla usan `label` y las de exportación `header`.
                  Se aceptan ambos: al leer solo uno, el otro juego de columnas
                  salía con las casillas en blanco, sin nombre. */}
              <span style={{ color: c.fija ? T.textFaint : T.text }}>
                {c.label || c.header || c.key}{c.fija ? " (siempre)" : ""}
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

// Selector de casillas múltiples genérico — se usa tanto para Mes como para Año.
// `opciones` = lista de valores disponibles; `todosLabel` = texto cuando no hay
// nada seleccionado (equivale a "todos").
export function MultiSelect({ opciones, seleccionados, onChange, todosLabel, unidadLabel = "" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false));

  const label = seleccionados.length === 0 ? todosLabel : seleccionados.length === 1 ? String(seleccionados[0]) : `${seleccionados.length}${unidadLabel}`;
  const toggleValor = (v) => onChange(seleccionados.includes(v) ? seleccionados.filter((x) => x !== v) : [...seleccionados, v]);
  const [ancla, setAncla] = useState({ right: 0 });
  /* v3.121.0: con más de 8 opciones el menú trae un cuadro para filtrarlas y la lista se desplaza. */
  const [filtro, setFiltro] = useState("");
  const conFiltro = opciones.length > 8;
  const sinAcentos = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const visibles = conFiltro && filtro.trim() ? opciones.filter((v) => sinAcentos(v).includes(sinAcentos(filtro.trim()))) : opciones;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => { setAncla(anclaMenu(ref.current)); setFiltro(""); setOpen((o) => !o); }}
        style={{ ...inputStyle, display: "inline-flex", alignItems: "center", gap: 8, width: 150, justifyContent: "space-between", cursor: "pointer" }}
      >
        <span>{label}</span>
        <span style={{ fontSize: 10, color: T.textFaint }}>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", ...ancla, zIndex: 50,
          background: T.panel, border: `1px solid ${T.border}`, borderRadius: 8,
          padding: 10, minWidth: 190, boxShadow: "0 8px 24px rgba(35,42,49,0.14)",
        }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.text, padding: "5px 4px", cursor: "pointer", borderBottom: `1px solid ${T.borderSoft}`, marginBottom: 4, paddingBottom: 8 }}>
            <input type="checkbox" checked={seleccionados.length === 0} onChange={() => onChange([])} />
            {todosLabel}
          </label>
          {conFiltro && (
            <input autoFocus value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar…"
              onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); if (filtro) setFiltro(""); else setOpen(false); } }}
              style={{ ...inputStyle, width: "100%", boxSizing: "border-box", marginBottom: 6, padding: "6px 8px", fontSize: 12 }} />
          )}
          <div style={conFiltro ? { maxHeight: 300, overflowY: "auto" } : undefined}>
            {visibles.map((v) => (
              <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.text, padding: "5px 4px", cursor: "pointer" }}>
                <input type="checkbox" checked={seleccionados.includes(v)} onChange={() => toggleValor(v)} />
                {v}
              </label>
            ))}
            {!visibles.length && <div style={{ fontSize: 12, color: T.textFaint, padding: "5px 4px" }}>Sin coincidencias</div>}
          </div>
          <Button variant="ghost" onClick={() => setOpen(false)} style={{ width: "100%", marginTop: 8 }}>Cerrar</Button>
        </div>
      )}
    </div>
  );
}

/* Con una ventana abierta sobre otra (p. ej. una confirmación encima de la
   edición masiva), Escape cierra solo la de arriba, no las dos. */
export const pilaModales = [];

export function Modal({ title, subtitle, onClose, children, width = 720, zIndex = 1000, cerrarAlHacerClicFuera = true }) {
  // onClose cambia en cada render de quien abre la ventana; se lee de un ref
  // para que la ventana entre a la pila UNA vez y no se reacomode encima de
  // otra que se abrió después.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const marca = {};
    pilaModales.push(marca);
    const onKey = (e) => { if (e.key === "Escape" && pilaModales[pilaModales.length - 1] === marca) onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const i = pilaModales.indexOf(marca);
      if (i >= 0) pilaModales.splice(i, 1);
    };
  }, []);

  return (
    <div
      role="dialog"
      /* Los modales no van en portal: uno abierto desde una celda vive
         dentro de la fila en el DOM, y su clic no debe abrir la edición. */
      data-sin-clic-fila=""
      style={{
        position: "fixed", inset: 0, background: "rgba(6,9,10,0.72)", zIndex,
        display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "48px 20px", overflowY: "auto",
      }}
      // Un clic fuera del diálogo lo cierra por defecto — cómodo para
      // selectores y vistas previas. Pero en un formulario con datos
      // capturados (una transacción, una partida a medio llenar), ese mismo
      // descuido borra el trabajo sin avisar. `cerrarAlHacerClicFuera={false}`
      // apaga esto: solo la ✕ o el botón Cancelar del propio formulario
      // pueden cerrarlo, que son acciones deliberadas.
      onClick={cerrarAlHacerClicFuera ? onClose : undefined}
    >
      <div
        style={{ ...panelStyle, width: "100%", maxWidth: width, position: "relative" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{title}</div>
            {subtitle && <div style={{ fontSize: 11, color: T.textFaint, marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: 6, color: T.textDim, cursor: "pointer", width: 28, height: 28, fontSize: 14, lineHeight: 1 }}
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const panelStyle = { background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 18 };

export function SortableTh({ label, sortKey, sort, setSort, width, onResizeStart, onDragStart, onDragOver, onDrop, sumLabel, title, alinear }) {
  const active = sort.key === sortKey;
  return (
    <th
      title={title}
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      style={{ ...thStyle, position: "relative", cursor: "pointer", userSelect: "none", width, color: active ? T.accent : thStyle.color,
               ...(alinear ? { textAlign: alinear } : {}) }}
      onClick={() => setSort((s) => (s.key === sortKey ? { key: sortKey, dir: s.dir === "asc" ? "desc" : "asc" } : { key: sortKey, dir: "asc" }))}
    >
      <div>{label}{active ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</div>
      {sumLabel && sumLabel.length > 0 && (
        /* Antes 9.5 px: no se leía. Ahora del tamaño del texto de la tabla. */
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: "none", letterSpacing: "normal", color: T.teal,
                      fontFamily: T.fontMono, marginTop: 4, lineHeight: 1.35 }}
             title="Suma de lo que se ve con los filtros actuales, por moneda">
          {sumLabel.map((linea, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>Σ {linea}</div>)}
        </div>
      )}
      {onResizeStart && (
        <span
          draggable={false}
          onMouseDown={(e) => onResizeStart(e)}
          onClick={(e) => e.stopPropagation()}
          style={{ position: "absolute", right: -3, top: 0, bottom: 0, width: 7, cursor: "col-resize", zIndex: 2 }}
        />
      )}
    </th>
  );
}

export function Paginador({ pag, etiqueta = "registros" }) {
  const ref = useRef(null);
  if (!pag || pag.total <= OPCIONES_POR_PAGINA[0]) return null;
  const n = (x) => Number(x).toLocaleString("es-MX");
  const ir = (destino) => {
    pag.irA(destino);
    // Si el inicio de la tabla quedó arriba de la vista, se regresa a él.
    requestAnimationFrame(() => {
      const caja = ref.current?.closest("table")?.parentElement || ref.current?.parentElement?.parentElement;
      if (caja && caja.getBoundingClientRect().top < 0) caja.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  };
  const boton = (txt, destino, apagado, titulo) => (
    <button type="button" onClick={() => ir(destino)} disabled={apagado} title={titulo}
      style={{
        border: `1px solid ${T.border}`, background: apagado ? "transparent" : T.panel,
        color: apagado ? T.textFaint : T.text, borderRadius: 6, padding: "4px 10px",
        fontSize: 13, lineHeight: 1.2, fontFamily: T.fontUI, cursor: apagado ? "default" : "pointer",
      }}>{txt}</button>
  );
  const unidad = pag.porGrupos ? "grupos" : etiqueta;
  return (
    <div ref={ref} style={{
      position: "sticky", left: 0, display: "flex", justifyContent: "space-between", alignItems: "center",
      gap: 12, flexWrap: "wrap", paddingTop: 12, fontSize: 12, color: T.textDim, fontFamily: T.fontUI,
    }}>
      <span>
        {pag.porPagina && pag.nPaginas > 1
          ? <>Mostrando <b style={{ color: T.text }}>{n(pag.ini + 1)}–{n(pag.fin)}</b> de {n(pag.total)} {unidad}</>
          : <>{n(pag.total)} {unidad}</>}
        {pag.porGrupos && <> · {n(pag.totalFilas)} {etiqueta}</>}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span>{pag.porGrupos ? "Grupos por página" : "Por página"}</span>
        <select value={pag.porPagina} onChange={(e) => pag.cambiarPorPagina(Number(e.target.value))}
          style={{ ...inputStyle, width: "auto", padding: "4px 6px", fontSize: 12.5 }}>
          {OPCIONES_POR_PAGINA.map((o) => <option key={o} value={o}>{o || "Todos"}</option>)}
        </select>
        {pag.nPaginas > 1 && (<>
          <span style={{ width: 6 }} />
          {boton("«", 1, pag.pagina === 1, "Primera página")}
          {boton("‹", pag.pagina - 1, pag.pagina === 1, "Página anterior")}
          <span style={{ minWidth: 104, textAlign: "center" }}>Página <b style={{ color: T.text }}>{pag.pagina}</b> de {pag.nPaginas}</span>
          {boton("›", pag.pagina + 1, pag.pagina === pag.nPaginas, "Página siguiente")}
          {boton("»", pag.nPaginas, pag.pagina === pag.nPaginas, "Última página")}
        </>)}
      </div>
    </div>
  );
}

/* v3.40.1: "separate" con espaciado 0 se ve igual que "collapse" con las líneas
   que usamos (solo inferiores), pero permite redondear las esquinas de los
   encabezados de grupo; con "collapse" el navegador ignora border-radius. */
export const tableStyle = { width: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: 12.5 };

export const thStyle = { textAlign: "left", padding: "8px 10px", color: T.textFaint, fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: `1px solid ${T.border}`, overflowWrap: "break-word", wordBreak: "break-word" };

export const tdStyle = { padding: "9px 10px", borderBottom: `1px solid ${T.borderSoft}`, color: T.text, overflowWrap: "break-word", wordBreak: "break-word" };
