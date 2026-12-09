/* Base común de Control de Presupuestos (v3.52.0, etapa 1 del reacomodo).
   Se movió tal cual desde App.jsx; App.jsx y los módulos lo importan de aquí. */

export const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

export const MES_ABR = {
  Enero: "ENE", Febrero: "FEB", Marzo: "MAR", Abril: "ABR", Mayo: "MAY", Junio: "JUN",
  Julio: "JUL", Agosto: "AGO", Septiembre: "SEP", Octubre: "OCT", Noviembre: "NOV", Diciembre: "DIC",
};

export const fmtPct = (n) => `${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })} %`;

export const money = (n, moneda = "MXP") =>
  (moneda === "USD" ? "$" : "$") +
  (Number(n) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
  (moneda === "USD" ? " USD" : "");

/**
 * Convierte un objeto de totales por moneda —{ MXP: 1000, USD: 50 }— en el
 * texto que se muestra en encabezados de reporte: "$1,000.00 MXP · $50.00 USD".
 *
 * Estaba repetida, byte por byte, en tres generadores de reporte distintos
 * (cada uno construido en una sesión separada). Se consolida aquí para que
 * un ajuste futuro al formato se haga una sola vez, no en tres.
 */
export const fmtTotalesPorMoneda = (t) => Object.entries(t)
  .map(([m, v]) => `$${(Number(v) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${m}`)
  .join("   ·   ");

/* ----------------------------------------------------------------------
   TIPO DE CAMBIO OFICIAL (Banxico, publicado en el DOF)
---------------------------------------------------------------------- */
/* Serie SF60653 de Banxico, la de la columna "Para pagos": para cada día, el
   tipo de cambio con que se convierten ese día las obligaciones en dólares
   (el publicado en el DOF el día hábil bancario anterior). Trae valor también
   en fin de semana. La carga la App una vez; los componentes la leen por
   contexto. */
/* Fecha LOCAL de hoy. El hoyLocalISO() general usa UTC: después de las 6 p.m. en
   México ya daría mañana, y el tipo de cambio sería el del día siguiente. */
export const hoyLocalISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* ----------------------------------------------------------------------
   FECHAS: toda la app muestra dd/mm/aa.
   La base guarda y la app compara en ISO (2026-10-06): ordena bien como
   texto y no depende del navegador. El formato es solo para mostrar, así
   que se aplica en el último momento y nunca se guarda.
   Las celdas de tablas, los encabezados de grupo, los PDF (autoTabla) y los
   Excel (escribirExcel) se convierten solos: cualquier texto que sea
   EXACTAMENTE una fecha ISO sale como dd/mm/aa. Lo que se arma a mano
   (avisos, títulos) usa fmtFecha.
   No aplica a los contratos, que llevan la fecha con letra (fechaLarga).
---------------------------------------------------------------------- */
export const RE_FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}(?::?\d{2})?)?)?$/;

export const esFechaIso = (v) => typeof v === "string" && RE_FECHA_ISO.test(v.trim());

export const dos = (n) => String(n).padStart(2, "0");

/* Un timestamp ("2026-10-28 16:00:39+00") es un instante: se pasa a la hora
   local antes de tomar el día, o lo de la noche saldría con el día siguiente.
   Una fecha sola ("2026-10-06") es un día y se toma tal cual. */
export function aFechaLocal(v) {
  if (v instanceof Date) return isNaN(v) ? null : v;
  const t = String(v ?? "").trim();
  const m = RE_FECHA_ISO.exec(t);
  if (!m) return null;
  if (m[4] === undefined) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Postgres manda la zona como "+00"; Date solo entiende "+00:00".
  const d = new Date(t.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return isNaN(d) ? null : d;
}

export function fmtFecha(v) {
  if (v === null || v === undefined || v === "") return "";
  const d = aFechaLocal(v);
  if (!d) return String(v);
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)}`;
}

export function fmtFechaHora(v) {
  if (v === null || v === undefined || v === "") return "";
  const d = aFechaLocal(v);
  if (!d) return String(v);
  return `${fmtFecha(d)} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/* Para celdas y valores que pueden ser fecha o no: si es una fecha ISO la
   formatea, y cualquier otra cosa (texto, número, JSX) pasa sin tocarse. */
export const mostrarFecha = (v) => (esFechaIso(v) ? (v.trim().length > 10 ? fmtFechaHora(v) : fmtFecha(v)) : v);

export const fechaCorta = fmtFecha;

/* ----------------------------------------------------------------------
   REPORTES OFICIALES Y DESVIACIONES
   ---------------------------------------------------------------------- */

/** Lunes de la semana a la que pertenece una fecha. */
export function lunesDe(fecha) {
  const d = fecha instanceof Date ? new Date(fecha) : new Date(`${fecha}T12:00:00`);
  const dia = d.getDay();               // 0 domingo … 6 sábado
  d.setDate(d.getDate() - ((dia + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export const numMx = (v) => (Number(v) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Leyenda de auditoría ("Creado por X · Editado por Y") para modales de edición.
// No muestra nada si el registro es nuevo, o si no hay datos de autoría aún
// (registros capturados antes de activar usuarios).
// Formatea un timestamp de Supabase (ISO) a algo legible en es-MX.
export function formatFechaHora(iso) {
  return fmtFechaHora(iso);
}

// Versión corta (sin año, sin "p.m." completo) para celdas angostas donde el
// formato completo se encima con la columna de al lado.
export function formatFechaCorta(iso) {
  return fmtFechaHora(iso);
}

/**
 * Agrega o quita `key` de un Set, sin mutar el original. El patrón "expandir
 * o contraer" (grupos, filas seleccionadas) se repetía igual cinco veces con
 * distinto nombre de variable; cada llamador sigue siendo dueño de a qué
 * setState se lo pasa.
 */
export const alternarEnSet = (prev, key) => {
  const next = new Set(prev);
  next.has(key) ? next.delete(key) : next.add(key);
  return next;
};

// Suma un campo de dinero sobre una lista de filas, separado por moneda (para
// no mezclar pesos con dólares) — para mostrarlo en el encabezado de la columna.
export function sumaPorMoneda(rows, montoKey, monedaKey = "moneda") {
  const totals = {};
  rows.forEach((r) => {
    /* Normalizada: un "usd", "Dólares" o "MXN" capturado así abría una
       línea aparte SIN etiqueta, que no se sabía de qué moneda era. */
    const crudo = String(r[monedaKey] || "MXP").trim().toUpperCase();
    const m = crudo === "USD" || crudo === "US$" || crudo.startsWith("DOL") || crudo.startsWith("DÓL") ? "USD" : "MXP";
    const v = Number(r[montoKey]) || 0;
    if (!v) return;
    totals[m] = (totals[m] || 0) + v;
  });
  // Una línea por moneda, siempre con su código: pesos primero.
  return Object.entries(totals).sort(([a], [b]) => (a === "MXP" ? -1 : b === "MXP" ? 1 : a.localeCompare(b)))
    .map(([m, v]) => `${money(v, "MXP")} ${m}`);
}

/* Todas las filas que caen bajo un nodo del árbol de grupos. */
export function filasDeNodo(node) {
  return node.type === "rows" ? node.rows : node.entries.flatMap((e) => filasDeNodo(e.child));
}
