rep('''function CompletarBorradoresPanel({ unidad, partidas = [], proveedores = [], cuentas = [], transacciones = [], transaccionesApi }) {
  const [sel, setSel] = useState({});''','''/* Anchos de columna de Completar borradores: con defaults propios, ajustables arrastrando
   el borde del encabezado (doble clic regresa al default) y guardados en este navegador. */
const COLS_COMPLETAR_TABLA = [
  { key: "dia", label: "Día", w: 88 },
  { key: "sol", label: "Solicitante / área", w: 170 },
  { key: "texto", label: "Proveedor (texto) · concepto", w: 250 },
  { key: "importe", label: "Importe", w: 115, derecha: true },
  { key: "proveedor", label: "Proveedor", w: 240 },
  { key: "zona", label: "Zona", w: 170 },
  { key: "proyecto", label: "Proyecto", w: 190 },
  { key: "partida", label: "Partida", w: 260 },
];
function useAnchosCompletar() {
  const LLAVE = "colw-completar-borradores";
  const [anchos, setAnchos] = useState(() => { try { return JSON.parse(localStorage.getItem(LLAVE) || "{}"); } catch { return {}; } });
  const ancho = (c) => anchos[c.key] || c.w;
  const guardar = (a) => { try { localStorage.setItem(LLAVE, JSON.stringify(a)); } catch { /* sin almacenamiento */ } };
  const arrastrar = (c, e) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = ancho(c);
    const mover = (ev) => setAnchos((a) => ({ ...a, [c.key]: Math.max(60, Math.round(w0 + ev.clientX - x0)) }));
    const soltar = () => {
      document.removeEventListener("mousemove", mover); document.removeEventListener("mouseup", soltar);
      document.body.style.cursor = "";
      setAnchos((a) => { guardar(a); return a; });
    };
    document.body.style.cursor = "col-resize";
    document.addEventListener("mousemove", mover); document.addEventListener("mouseup", soltar);
  };
  const reiniciar = (c) => setAnchos((a) => { const n = { ...a }; delete n[c.key]; guardar(n); return n; });
  return { ancho, arrastrar, reiniciar };
}

function CompletarBorradoresPanel({ unidad, partidas = [], proveedores = [], cuentas = [], transacciones = [], transaccionesApi }) {
  const anchosCol = useAnchosCompletar();
  const [sel, setSel] = useState({});''')
rep('''        <div style={{ overflowX: "auto" }}>
          <table style={{ ...tableStyle, minWidth: 1250 }}>
            <thead>
              <tr>
                <th style={thStyle}>Día</th>
                <th style={thStyle}>Solicitante / área</th>
                <th style={thStyle}>Proveedor (texto) · concepto</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Importe</th>
                {CAMPOS_COMPLETAR.map((c) => <th key={c.key} style={{ ...thStyle, minWidth: 190 }}>{c.label}</th>)}
              </tr>
            </thead>''','''        <div style={{ overflow: "auto", maxWidth: "100%", maxHeight: "70vh", border: `1px solid ${T.borderSoft}`, borderRadius: 6 }}>
          <table style={{ ...tableStyle, tableLayout: "fixed", width: COLS_COMPLETAR_TABLA.reduce((s, c) => s + anchosCol.ancho(c), 0) }}>
            <colgroup>{COLS_COMPLETAR_TABLA.map((c) => <col key={c.key} style={{ width: anchosCol.ancho(c) }} />)}</colgroup>
            <thead>
              <tr>
                {COLS_COMPLETAR_TABLA.map((c) => (
                  <th key={c.key} style={{ ...thStyle, position: "sticky", top: 0, zIndex: 1, background: T.panel,
                    textAlign: c.derecha ? "right" : "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: 12 }}>
                    {c.label}
                    <span onMouseDown={(e) => anchosCol.arrastrar(c, e)} onDoubleClick={() => anchosCol.reiniciar(c)}
                      title="Arrastra para cambiar el ancho; doble clic para regresarlo"
                      style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 7, cursor: "col-resize",
                        borderRight: `2px solid ${T.borderSoft}` }} />
                  </th>
                ))}
              </tr>
            </thead>''')
rep('''                  <td style={{ ...tdStyle, whiteSpace: "nowrap", fontSize: 12 }}>{t.dia ? fmtFecha(t.dia) : "—"}</td>
                  <td style={{ ...tdStyle, fontSize: 12 }}>{t.solicitante || "—"}<div style={{ color: T.textFaint, fontSize: 11 }}>{t.area || ""}</div></td>
                  <td style={{ ...tdStyle, fontSize: 12, maxWidth: 280 }}>''','''                  <td style={{ ...tdStyle, whiteSpace: "nowrap", fontSize: 12, verticalAlign: "top" }}>{t.dia ? fmtFecha(t.dia) : "—"}</td>
                  <td style={{ ...tdStyle, fontSize: 12, verticalAlign: "top", overflowWrap: "anywhere" }}>{t.solicitante || "—"}<div style={{ color: T.textFaint, fontSize: 11 }}>{t.area || ""}</div></td>
                  <td style={{ ...tdStyle, fontSize: 12, verticalAlign: "top", overflow: "hidden" }}>''')
rep('''                  <td style={{ ...tdStyle, textAlign: "right", fontFamily: T.fontMono, fontSize: 12, whiteSpace: "nowrap" }}>{money(t.importe, t.moneda)}</td>''','''                  <td style={{ ...tdStyle, textAlign: "right", fontFamily: T.fontMono, fontSize: 12, whiteSpace: "nowrap", verticalAlign: "top" }}>{money(t.importe, t.moneda)}</td>''')
rep('''    <Panel title="Completar borradores"''','''    <div style={{ minWidth: 0, maxWidth: "100%" }}>
    <Panel title="Completar borradores"''')
rep('''          </table>
        </div>
      )}
    </Panel>
  );
}

function PegarTransaccionesPanel({''','''          </table>
        </div>
      )}
    </Panel>
    </div>
  );
}

function PegarTransaccionesPanel({''')
