/* v3.61.1 — Versión nueva publicada mientras la app estaba abierta.
   Cada publicación cambia el nombre de los archivos que se cargan bajo
   demanda (pdf-lib, Excel, etc.). Una pestaña abierta desde antes sigue
   pidiendo los nombres viejos, que ya no existen, y la carga falla
   ("No se pudo cargar la herramienta de PDF"). Si eso pasa, se recarga la
   página una sola vez para tomar la versión nueva; si vuelve a fallar en
   menos de un minuto, ya no se recarga (sería un problema de red). */
const CLAVE = "recarga-version-nueva";

export function esFallaDeCarga(err) {
  const m = String(err?.message || err || "");
  return /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically|ChunkLoadError|Unable to preload/i.test(m);
}

export function recargarPorVersionNueva() {
  try {
    const ultima = Number(sessionStorage.getItem(CLAVE) || 0);
    if (Date.now() - ultima < 60000) return false;
    sessionStorage.setItem(CLAVE, String(Date.now()));
  } catch { /* sin almacenamiento: se intenta igual */ }
  window.location.reload();
  return true;
}
