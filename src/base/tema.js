/* Base común de Control de Presupuestos (v3.52.0, etapa 1 del reacomodo).
   Se movió tal cual desde App.jsx; App.jsx y los módulos lo importan de aquí. */

/* ----------------------------------------------------------------------
   TOKENS
---------------------------------------------------------------------- */
/* ----------------------------------------------------------------------
   TEMA CLARO / OSCURO — el mismo esquema que Control de Inventarios.
   Las dos paletas tienen las mismas llaves y toda la app pinta desde T, así
   que cambiar de tema es cambiar de objeto. Se escoge al cargar la página y
   cambiarlo recarga: T se lee al pintar, y recargar es la única forma de que
   ningún componente se quede con colores del tema anterior.
   El default es el claro, el que la app ha tenido siempre.
   Los PDF y los Excel NO siguen el tema: son documentos para imprimir y
   mandar, y llevan sus propios colores.
---------------------------------------------------------------------- */
export const PALETA_CLARA = {
  bg: "#F5F6F8",
  panel: "#FFFFFF",
  panelAlt: "#ECEEF1",
  border: "#DCDFE3",
  borderSoft: "#E7E9EC",
  text: "#232A31",
  textDim: "#5B6B79",
  textFaint: "#8B99A6",
  accent: "#3E5C76",
  accentDim: "#2F4A63",
  accentBg: "#DCE4EC",
  amber: "#B8791C",
  amberDim: "#8A5A16",
  teal: "#1E8F73",
  red: "#C0483F",
  blue: "#3E6E8E",
  onAccent: "#FFFFFF",      // letra sobre fondo `accent` (botón principal, pestaña activa)
  /* Texto seleccionado: color propio. Con accentBg, que también pinta la fila
     bajo el cursor y lo activo, la selección se perdía encima de una fila. */
  sel: "#2F4A63",
  selText: "#FFFFFF",
  avisoBg: "#FDF8EF",       // fondo de los avisos con borde ámbar
  fondoUsd: "#EEF4FB",      // renglones en dólares
  ppd: "#6E56A0",           // compras en parcialidades
  fondoPpd: "#F6F3FB",
  niveles: ["#EEF1F4", "#F4F6F8", "#F8F9FB"],       // grupos anidados de tablas
  tablaHead: "#D2D6DB",     // encabezado y total del reporte comparativo
  tablaCelda: "#EEF0F2",
  tablaNiveles: ["#DCE1E6", "#E6EAEE", "#EEF1F4"],
  sombra: "rgba(0,0,0,0.18)",
  esquema: "light",         // color-scheme de los controles nativos (fecha, select)
  fontUI: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontMono: "ui-monospace, SFMono-Regular, 'SF Mono', Consolas, 'Liberation Mono', monospace",
};

/* Oscuro: el de Inventarios. Los acentos se aclaran porque un azul o un rojo
   oscuros no se leen sobre fondo oscuro, y `accentDim` pasa a ser texto claro. */
export const PALETA_OSCURA = {
  bg: "#16181A",
  panel: "#1E2124",
  panelAlt: "#2A2E31",
  border: "#33373B",
  borderSoft: "#2A2E31",
  text: "#E7E5DF",
  textDim: "#A2A6A9",
  textFaint: "#6B7074",
  accent: "#7FA7C9",
  accentDim: "#B9D2E8",
  accentBg: "#25313C",
  amber: "#D9B264",
  amberDim: "#E6C88A",
  teal: "#7FB8A5",
  red: "#E48A7D",
  blue: "#8DB4DC",
  onAccent: "#11161B",
  sel: "#4F7CA3",
  selText: "#FFFFFF",
  avisoBg: "#2B261A",
  fondoUsd: "#1F2A35",
  ppd: "#B4A0DC",
  fondoPpd: "#252235",
  niveles: ["#2A2E31", "#25292C", "#212427"],
  tablaHead: "#33383D",
  tablaCelda: "#202326",
  tablaNiveles: ["#30353A", "#2B3034", "#26292D"],
  sombra: "rgba(0,0,0,0.55)",
  esquema: "dark",
  fontUI: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontMono: "ui-monospace, SFMono-Regular, 'SF Mono', Consolas, 'Liberation Mono', monospace",
};

export const TEMA_CLAVE = "cp.tema";

export const TEMA = (() => { try { return window.localStorage.getItem(TEMA_CLAVE) || "claro"; } catch { return "claro"; } })();

export const T = TEMA === "oscuro" ? PALETA_OSCURA : PALETA_CLARA;

export function cambiarTema() {
  try { window.localStorage.setItem(TEMA_CLAVE, TEMA === "oscuro" ? "claro" : "oscuro"); } catch { /* sin almacenamiento */ }
  window.location.reload();
}
