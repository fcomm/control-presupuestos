/* Base común de Control de Presupuestos (v3.52.0, etapa 1 del reacomodo).
   Se movió tal cual desde App.jsx; App.jsx y los módulos lo importan de aquí. */
import { useState, useEffect } from "react";
import { filasDeNodo } from "./formato";

// Como useState, pero respaldado en sessionStorage — sobrevive cambios de
// pestaña/vista mientras la sesión del navegador siga abierta (se pierde al
// cerrar la pestaña o el navegador, a propósito).
export function useSessionState(key, defaultValue) {
  const [value, setValue] = useState(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw !== null ? JSON.parse(raw) : defaultValue;
    } catch {
      return defaultValue;
    }
  });
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, [key, value]);
  return [value, setValue];
}

/**
 * Como useSessionState, pero en localStorage: sobrevive a cerrar la pestaña.
 *
 * Se reserva para PREFERENCIAS DE TRABAJO —agrupamientos, orden de columnas—
 * no para filtros. Un filtro persistido es peligroso: la app abriría mostrando
 * el periodo que quedó de la última vez y esa cifra se leería como si fuera la
 * actual. El acomodo visual, en cambio, no cambia lo que los números dicen.
 *
 * `sanear` limpia lo guardado antes de usarlo. Hace falta porque una
 * preferencia apunta a campos POR NOMBRE, y los campos cambian: al retirar
 * `es_recurrente` cualquier orden guardado que lo usara habría quedado
 * apuntando al vacío.
 */
export function usePrefState(key, defaultValue, sanear) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return defaultValue;
      const guardado = JSON.parse(raw);
      return sanear ? sanear(guardado, defaultValue) : guardado;
    } catch {
      return defaultValue;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, [key, value]);
  return [value, setValue];
}

// Igual que useSessionState, pero para un Set (ej. filas colapsadas) — un Set
// no se guarda directo como JSON, así que se convierte a/desde arreglo por dentro.
export function useSessionSetState(key, defaultArray = []) {
  const [arr, setArr] = useSessionState(key, defaultArray);
  const set = new Set(arr);
  const setSet = (next) => {
    setArr((prevArr) => {
      const prevSet = new Set(prevArr);
      const nextSet = typeof next === "function" ? next(prevSet) : next;
      return [...nextSet];
    });
  };
  return [set, setSet];
}

// Recuerda qué columnas están ocultas (por tabla, via localStorage).
export function useColumnVisibility(storageKey, columns) {
  const [hidden, setHidden] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(storageKey) || "[]")); } catch { return new Set(); }
  });
  const toggle = (key) => {
    setHidden((h) => {
      const next = new Set(h);
      next.has(key) ? next.delete(key) : next.add(key);
      try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch {}
      return next;
    });
  };
  const showAll = () => {
    setHidden(new Set());
    try { localStorage.setItem(storageKey, JSON.stringify([])); } catch {}
  };
  const visible = columns.filter((c) => !hidden.has(c.key));
  return { visible, hidden, toggle, showAll };
}

/**
 * Cierra algo (un dropdown, un popup) al hacer clic fuera de `ref`.
 *
 * Estaba repetida, idéntica, en ColumnVisibilityControl, GroupByControl y
 * MultiSelect — los tres popups siguen el mismo patrón: abren con estado
 * local y se cierran al hacer clic afuera.
 *
 * Deps vacías a propósito, igual que el original: `ref` (de useRef) y
 * `onOutside` (normalmente `() => setOpen(false)`, con `setOpen` estable)
 * no necesitan volver a suscribir el listener en cada render.
 */
export function useClickOutside(ref, onOutside) {
  useEffect(() => {
    const onClickFuera = (e) => { if (ref.current && !ref.current.contains(e.target)) onOutside(); };
    document.addEventListener("mousedown", onClickFuera);
    return () => document.removeEventListener("mousedown", onClickFuera);
  }, []);
}

// Sortable table header + generic multi-type comparator (used by Partidas & Transacciones tables)
// Recuerda el ancho de cada columna (por tabla, via localStorage) y expone el
// manejador para arrastrar el borde derecho de un encabezado y redimensionarlo.
export function useColumnWidths(storageKey, defaultWidth = 160) {
  const [widths, setWidths] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch { return {}; }
  });
  const getWidth = (key) => widths[key] || defaultWidth;
  const startResize = (key, e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = getWidth(key);
    const onMove = (ev) => {
      const next = Math.max(70, startWidth + (ev.clientX - startX));
      setWidths((w) => ({ ...w, [key]: next }));
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      setWidths((w) => {
        try { localStorage.setItem(storageKey, JSON.stringify(w)); } catch {}
        return w;
      });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };
  return { getWidth, startResize };
}

// Recuerda el ORDEN de las columnas (por tabla, via localStorage) y reordena la
// lista de columnas visibles según esa preferencia. Las columnas nuevas — las
// que aún no existían cuando se guardó la preferencia — se insertan en su lugar
// natural (justo después de la que las precede en la definición), no al final:
// si se agregaran al final, una columna nueva aparecería escondida al extremo
// derecho de la tabla y parecería que no se agregó.
export function useColumnOrder(storageKey, columns) {
  const [order, setOrder] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) || "[]"); } catch { return []; }
  });
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const ordered = order.filter((k) => byKey.has(k)).map((k) => byKey.get(k));
  columns.forEach((c, i) => {
    if (order.includes(c.key)) return;
    const previa = columns.slice(0, i).reverse().find((x) => ordered.some((o) => o.key === x.key));
    const at = previa ? ordered.findIndex((o) => o.key === previa.key) + 1 : ordered.length;
    ordered.splice(at, 0, c);
  });

  const moveColumn = (draggedKey, targetKey) => {
    if (draggedKey === targetKey) return;
    const keys = ordered.map((c) => c.key);
    const from = keys.indexOf(draggedKey);
    const to = keys.indexOf(targetKey);
    if (from === -1 || to === -1) return;
    const next = [...keys];
    next.splice(from, 1);
    next.splice(to, 0, draggedKey);
    setOrder(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
  };

  return { ordered, moveColumn };
}

/* ----------------------------------------------------------------------
   PAGINACIÓN
   La paginación es solo de PANTALLA: filtros, totales, selección "todas",
   exportaciones y reportes siguen trabajando sobre la lista completa.
   Con agrupamiento se paginan los grupos de primer nivel, nunca se parte un
   grupo: su subtotal sería de media página y mentiría.
---------------------------------------------------------------------- */
export const OPCIONES_POR_PAGINA = [25, 50, 100, 250, 0];

// 0 = Todos
export function usePaginacion(clave, filas = [], { agrupado = null, reinicio = null, porDefecto = 50 } = {}) {
  const [porPagina, setPorPagina] = usePrefState(`pref-paginacion-${clave}`, porDefecto,
    (g, d) => (OPCIONES_POR_PAGINA.includes(g) ? g : d));
  const [pagina, setPagina] = useState(1);
  // Cambiar filtros u orden regresa a la página 1; editar una fila no.
  const firma = JSON.stringify(reinicio);
  useEffect(() => { setPagina(1); }, [firma]);
  const porGrupos = !!(agrupado && agrupado.type !== "rows" && Array.isArray(agrupado.entries));
  const total = porGrupos ? agrupado.entries.length : filas.length;
  const nPaginas = porPagina ? Math.max(1, Math.ceil(total / porPagina)) : 1;
  const actual = Math.min(Math.max(1, pagina), nPaginas);
  const ini = porPagina ? (actual - 1) * porPagina : 0;
  const fin = porPagina ? Math.min(total, ini + porPagina) : total;
  return {
    filas: porGrupos ? filas : filas.slice(ini, fin),
    agrupado: porGrupos ? { ...agrupado, entries: agrupado.entries.slice(ini, fin) } : agrupado,
    // Filas antes de esta página: para que la numeración (#) siga corrida.
    offset: porGrupos ? agrupado.entries.slice(0, ini).reduce((a, e) => a + filasDeNodo(e.child).length, 0) : ini,
    pagina: actual, nPaginas, total, ini, fin, porPagina, porGrupos, totalFilas: filas.length,
    irA: (n) => setPagina(Math.min(Math.max(1, n), nPaginas)),
    cambiarPorPagina: (n) => { setPorPagina(n); setPagina(1); },
  };
}
