import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { recargarPorVersionNueva } from "./base/recarga";

// v3.61.1: si se publicó una versión nueva con la app abierta, Vite avisa al
// fallar la carga de un módulo; se recarga una vez para tomar la nueva.
window.addEventListener("vite:preloadError", (e) => {
  if (recargarPorVersionNueva()) e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
