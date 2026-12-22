rep('''  const agregarCuenta = async () => {
    if (!editId) return;
    if (!nuevaCuenta.banco.trim() && !nuevaCuenta.clabe.trim() && !nuevaCuenta.numero_cuenta.trim()) return;
    try {
      await cuentasApi.insert({ id: uid(), proveedor_id: editId, ...nuevaCuenta });
      setNuevaCuenta(cuentaBlank);
    } catch (err) {
      alert("No se pudo agregar la cuenta: " + (err.message || err));
    }
  };
  const eliminarCuenta = (id) => eliminarCuentaBancaria(cuentasApi, id);''','''  /* v3.118.0: las cuentas también se editan en el catálogo (antes solo agregar y eliminar). */
  const [cuentaCatEditId, setCuentaCatEditId] = useState(null);
  const editarCuentaCat = (c) => {
    setCuentaCatEditId(c.id);
    setNuevaCuenta({ banco: c.banco || "", sucursal: c.sucursal || "", swift: c.swift || "",
      clabe: c.clabe || "", numero_cuenta: c.numero_cuenta || "", divisa: c.divisa || "MXP" });
  };
  const cancelarCuentaCat = () => { setCuentaCatEditId(null); setNuevaCuenta(cuentaBlank); };
  const agregarCuenta = async () => {
    if (!editId) return;
    if (!nuevaCuenta.banco.trim() && !nuevaCuenta.clabe.trim() && !nuevaCuenta.numero_cuenta.trim()) return;
    const solo = (v) => { const d = String(v || "").replace(/\\D/g, ""); return d || String(v || "").trim(); };
    const limpia = { ...nuevaCuenta, banco: nuevaCuenta.banco.trim(), sucursal: nuevaCuenta.sucursal.trim(), swift: nuevaCuenta.swift.trim().toUpperCase(),
      clabe: solo(nuevaCuenta.clabe), numero_cuenta: solo(nuevaCuenta.numero_cuenta) };
    if (/^\\d+$/.test(limpia.clabe) && limpia.clabe.length !== 18 && !confirm(`La CLABE tiene ${limpia.clabe.length} dígitos (debe tener 18). ¿Guardarla así?`)) return;
    try {
      if (cuentaCatEditId) await cuentasApi.update(cuentaCatEditId, limpia);
      else await cuentasApi.insert({ id: uid(), proveedor_id: editId, ...limpia });
      setCuentaCatEditId(null);
      setNuevaCuenta(cuentaBlank);
    } catch (err) {
      alert("No se pudo guardar la cuenta: " + (err.message || err));
    }
  };
  const eliminarCuenta = (id) => { if (id === cuentaCatEditId) cancelarCuentaCat(); return eliminarCuentaBancaria(cuentasApi, id); };''')
rep('''  const startEdit = (p) => { setForm(p); setEditId(p.id); setNuevaCuenta(cuentaBlank); setModalOpen(true); };
  const closeModal = () => { setModalOpen(false); setEditId(null); setForm(blank); setNuevaCuenta(cuentaBlank); };''','''  const startEdit = (p) => { setForm(p); setEditId(p.id); setNuevaCuenta(cuentaBlank); setCuentaCatEditId(null); setModalOpen(true); };
  const closeModal = () => { setModalOpen(false); setEditId(null); setForm(blank); setNuevaCuenta(cuentaBlank); setCuentaCatEditId(null); };''')
rep('''                    {cuentasDelProveedor.map((c) => (
                      <tr key={c.id}>''','''                    {cuentasDelProveedor.map((c) => (
                      <tr key={c.id} style={c.id === cuentaCatEditId ? { background: T.accentBg } : undefined}>''')
rep('''                        <td style={tdStyle}><Button variant="danger" onClick={() => eliminarCuenta(c.id)}>Eliminar</Button></td>''','''                        <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                          <Button type="button" variant="ghost" onClick={() => editarCuentaCat(c)} style={{ marginRight: 6 }}>Editar</Button>
                          <Button variant="danger" onClick={() => eliminarCuenta(c.id)}>Eliminar</Button>
                        </td>''')
rep('''                <Button type="button" onClick={agregarCuenta}>+ Agregar cuenta</Button>
              </div>
            </div>
          ) : (''','''                <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
                  <Button type="button" variant={cuentaCatEditId ? "primary" : undefined} onClick={agregarCuenta}>{cuentaCatEditId ? "Guardar cuenta" : "+ Agregar cuenta"}</Button>
                  {cuentaCatEditId && <Button type="button" variant="ghost" onClick={cancelarCuentaCat}>Cancelar</Button>}
                </div>
              </div>
              {cuentaCatEditId && <div style={{ fontSize: 11.5, color: T.accent }}>Editando la cuenta resaltada. Las transacciones que la usan toman los datos nuevos.</div>}
            </div>
          ) : (''')
