rep('''function AppPrincipal() {''','''/* v3.91.0: cierre de sesión por inactividad para quien no es administrador.
   La última actividad se comparte entre pestañas (localStorage): mover el ratón en una
   cuenta para todas. Un minuto antes avisa con la opción de seguir conectado. Si la
   computadora estuvo suspendida más tiempo del límite, al volver se cierra en seguida. */
const AUTO_LOGOUT_MIN = 30;
const AUTO_LOGOUT_AVISO_SEG = 60;
const LLAVE_ACTIVIDAD = "ultima-actividad-app";
function AutoLogout({ activo }) {
  const [restan, setRestan] = useState(null);   // segundos que faltan, cuando ya se avisa
  useEffect(() => {
    if (!activo) { setRestan(null); return; }
    const limite = AUTO_LOGOUT_MIN * 60 * 1000;
    const leer = () => { try { return Number(localStorage.getItem(LLAVE_ACTIVIDAD)) || Date.now(); } catch { return Date.now(); } };
    let ultimaEscritura = 0;
    const marcar = () => {
      const ahora = Date.now();
      if (ahora - ultimaEscritura < 5000) return;   // no escribir en cada movimiento
      ultimaEscritura = ahora;
      try { localStorage.setItem(LLAVE_ACTIVIDAD, String(ahora)); } catch { /* sin almacenamiento */ }
    };
    // Al entrar: si la última actividad guardada ya venció, se cierra; si no, cuenta desde ahora.
    if (Date.now() - leer() > limite) { supabase.auth.signOut(); return; }
    ultimaEscritura = 0; marcar();
    const eventos = ["mousemove", "mousedown", "keydown", "wheel", "touchstart", "scroll"];
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true, capture: true }));
    const revisar = () => {
      const falta = limite - (Date.now() - leer());
      if (falta <= 0) { supabase.auth.signOut(); return; }
      setRestan(falta <= AUTO_LOGOUT_AVISO_SEG * 1000 ? Math.ceil(falta / 1000) : null);
    };
    const iv = setInterval(revisar, 1000);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", revisar);
      eventos.forEach((e) => window.removeEventListener(e, marcar, { capture: true }));
    };
  }, [activo]);
  if (!activo || restan === null) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 5000, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 12, padding: "22px 26px", width: "min(420px, 92vw)", textAlign: "center" }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>¿Sigues ahí?</div>
        <div style={{ fontSize: 13, color: T.textDim, marginBottom: 16 }}>
          Por inactividad, tu sesión se cerrará en <b style={{ color: T.text }}>{restan} s</b>. Lo que no hayas guardado se perderá.
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <Button onClick={() => { try { localStorage.setItem(LLAVE_ACTIVIDAD, String(Date.now())); } catch { /* */ } setRestan(null); }}>Seguir conectado</Button>
          <Button variant="ghost" onClick={() => supabase.auth.signOut()}>Cerrar sesión</Button>
        </div>
      </div>
    </div>
  );
}

function AppPrincipal() {''')
rep('''            {TEMA === "oscuro" ? "Tema claro" : "Tema oscuro"}
          </button>
          <Button variant="ghost" onClick={() => supabase.auth.signOut()}>Cerrar sesión</Button>
        </div>
      </div>''','''            {TEMA === "oscuro" ? "Tema claro" : "Tema oscuro"}
          </button>
          <Button variant="ghost" onClick={() => supabase.auth.signOut()}>Cerrar sesión</Button>
          <AutoLogout activo={!!session && !!miPerfil && !miPerfil.es_admin} />
        </div>
      </div>''')
