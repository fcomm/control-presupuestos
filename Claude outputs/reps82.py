rep('''function PegarTransaccionesPanel({ unidad, partidas, proveedores, cuentas = [], transaccionesApi, transacciones = [] }) {
  const [filas, setFilas] = useState(() => Array.from({ length: 12 }, filaPegarVacia));
  const [moneda, setMoneda] = useState("MXP");
  const [partidaId, setPartidaId] = useState("");
  const [dia, setDia] = useState(hoyLocalISO());''','''/* v3.82.0: el avance de Pegar desde Excel se guarda en este navegador (por compañía), así no se
   pierde al cambiar de pestaña, de sección o al recargar. Se borra con Vaciar o al insertar todo. */
const llaveBorradorPegar = (unidad) => `pegar-excel-borrador-${unidad || "-"}`;
function leerBorradorPegar(unidad) {
  try {
    const b = JSON.parse(localStorage.getItem(llaveBorradorPegar(unidad)) || "null");
    return b && Array.isArray(b.filas) && b.filas.length ? b : null;
  } catch { return null; }
}
const filaPegarConDatos = (f) => COLS_PEGAR.some((c) => String(f[c.key] ?? "").trim() !== "") || !!f._padreId;

function PegarTransaccionesPanel({ unidad, partidas, proveedores, cuentas = [], transaccionesApi, transacciones = [] }) {
  const borradorIni = useMemo(() => leerBorradorPegar(unidad), []);
  const [filas, setFilas] = useState(() => borradorIni?.filas || Array.from({ length: 12 }, filaPegarVacia));
  const [moneda, setMoneda] = useState(borradorIni?.moneda || "MXP");
  const [partidaId, setPartidaId] = useState(borradorIni?.partidaId || "");
  const [dia, setDia] = useState(borradorIni?.dia || hoyLocalISO());
  const [borradorGuardado, setBorradorGuardado] = useState(!!borradorIni);
  // Al cambiar de compañía se carga su propio borrador (o una cuadrícula limpia).
  const unidadBorrador = useRef(unidad);
  useEffect(() => {
    if (unidadBorrador.current === unidad) return;
    unidadBorrador.current = unidad;
    const b = leerBorradorPegar(unidad);
    setFilas(b?.filas || Array.from({ length: 12 }, filaPegarVacia));
    setMoneda(b?.moneda || "MXP"); setPartidaId(b?.partidaId || ""); setDia(b?.dia || hoyLocalISO());
    setBorradorGuardado(!!b);
  }, [unidad]);
  useEffect(() => {
    if (unidadBorrador.current !== unidad) return;
    const t = setTimeout(() => {
      try {
        if (filas.some(filaPegarConDatos)) {
          localStorage.setItem(llaveBorradorPegar(unidad), JSON.stringify({ filas, moneda, partidaId, dia, guardado: new Date().toISOString() }));
          setBorradorGuardado(true);
        } else {
          localStorage.removeItem(llaveBorradorPegar(unidad));
          setBorradorGuardado(false);
        }
      } catch { /* sin almacenamiento: se sigue sin guardar */ }
    }, 400);
    return () => clearTimeout(t);
  }, [filas, moneda, partidaId, dia, unidad]);''')
rep('''        <Button variant="ghost" onClick={() => { if (confirm("¿Vaciar toda la cuadrícula?")) { setFilas(Array.from({ length: 12 }, filaPegarVacia)); setAviso(null); } }}>Vaciar</Button>
        <div style={{ flex: 1 }} />''','''        <Button variant="ghost" onClick={() => { if (confirm("¿Vaciar toda la cuadrícula?")) { setFilas(Array.from({ length: 12 }, filaPegarVacia)); setAviso(null); } }}>Vaciar</Button>
        {borradorGuardado && (
          <span style={{ fontSize: 11.5, color: T.textFaint }} title="Se guarda en este navegador: puedes cambiar de pestaña o recargar sin perderlo. Vaciar lo borra.">💾 Avance guardado</span>
        )}
        <div style={{ flex: 1 }} />''')
