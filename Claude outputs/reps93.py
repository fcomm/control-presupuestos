rep('''const pendienteDeRegistro = (t) =>''','''/* v3.93.0: la cuenta que se pone sola al elegir proveedor: si tiene una sola cuenta, esa;
   si tiene varias pero solo una en la moneda de la transacción, esa. Si no, ninguna. */
function cuentaAutomatica(cuentas, proveedorId, moneda) {
  if (!proveedorId) return "";
  const todas = cuentas.filter((c) => c.proveedor_id === proveedorId);
  if (todas.length === 1) return todas[0].id;
  const enMoneda = todas.filter((c) => mismaMoneda(c.divisa || "MXP", moneda || "MXP"));
  return enMoneda.length === 1 ? enMoneda[0].id : "";
}

const pendienteDeRegistro = (t) =>''')
rep('''  const cuentasDelProveedorSeleccionado = form.proveedor_id ? cuentasApi.rows.filter((c) => c.proveedor_id === form.proveedor_id) : [];

  const submit = async (e) => {''','''  const cuentasDelProveedorSeleccionado = form.proveedor_id ? cuentasApi.rows.filter((c) => c.proveedor_id === form.proveedor_id) : [];
  // Si el proveedor tiene una sola cuenta (o llega su cuenta después de darlo de alta), se pone sola.
  useEffect(() => {
    if (!form.proveedor_id || form.cuenta_id) return;
    const id = cuentaAutomatica(cuentasApi.rows, form.proveedor_id, form.moneda);
    if (id) setForm((f) => (f.proveedor_id === form.proveedor_id && !f.cuenta_id ? { ...f, cuenta_id: id } : f));
  }, [form.proveedor_id, form.moneda, cuentasDelProveedorSeleccionado.length]);

  const submit = async (e) => {''')
rep('''  const cuentasDelProveedorSeleccionado = form.proveedor_id ? cuentasApi.rows.filter((c) => c.proveedor_id === form.proveedor_id) : [];
  const transUnidad = useMemo(''','''  const cuentasDelProveedorSeleccionado = form.proveedor_id ? cuentasApi.rows.filter((c) => c.proveedor_id === form.proveedor_id) : [];
  // v3.93.0: si el proveedor tiene una sola cuenta (o una sola en la moneda), se pone sola.
  useEffect(() => {
    if (!form.proveedor_id || form.cuenta_id) return;
    const id = cuentaAutomatica(cuentasApi.rows, form.proveedor_id, form.moneda);
    if (id) setForm((f) => (f.proveedor_id === form.proveedor_id && !f.cuenta_id ? { ...f, cuenta_id: id } : f));
  }, [form.proveedor_id, form.moneda, cuentasDelProveedorSeleccionado.length]);
  const transUnidad = useMemo(''')
