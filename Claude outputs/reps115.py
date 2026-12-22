rep('''    { key: "proyecto", label: "Proyecto", render: (t) => t.proyecto || "—" },
    { key: "zona", label: "Zona", render: (t) => t.zona || "—" },''','''    {
      /* v3.115.0: la cuenta a la que se paga (la elegida en la transacción). Si no hay una elegida,
         se dice por qué: el proveedor no tiene cuentas, tiene varias y falta elegir, o solo viene la
         del documento importado. */
      key: "cuenta_bancaria", label: "Cuenta bancaria", corto: "Cuenta",
      render: (t) => {
        const c = t.cuenta_id ? cuentasApi.rows.find((x) => x.id === t.cuenta_id) : null;
        const mono = { fontFamily: T.fontMono, fontSize: 11.5 };
        if (c) {
          const num = c.clabe || c.numero_cuenta || "";
          return (
            <span title={[c.banco, c.clabe && `CLABE ${c.clabe}`, c.numero_cuenta && `Cuenta ${c.numero_cuenta}`, c.divisa, c.swift && `SWIFT ${c.swift}`].filter(Boolean).join("\\n")} style={{ lineHeight: 1.35 }}>
              <span style={{ color: T.text }}>{c.banco || "—"}</span>
              <span style={{ display: "block", ...mono, color: T.textDim }}>{num}{c.divisa && c.divisa !== "MXN" && c.divisa !== "MXP" ? ` · ${c.divisa}` : ""}</span>
            </span>
          );
        }
        const delProv = t.proveedor_id ? cuentasApi.rows.filter((x) => x.proveedor_id === t.proveedor_id) : [];
        if (t.clabe_importada) return (
          <span title="Viene del documento importado; no está elegida una cuenta del catálogo" style={{ lineHeight: 1.35 }}>
            <span style={{ color: T.amber, fontSize: 11.5 }}>{t.banco_importado || "Sin elegir"}</span>
            <span style={{ display: "block", ...mono, color: T.textFaint }}>{t.clabe_importada}</span>
          </span>
        );
        if (delProv.length) return <span style={{ color: T.amber, fontSize: 11.5 }} title={delProv.map((x) => `${x.banco || ""} ${x.clabe || x.numero_cuenta || ""}`).join("\\n")}>Sin elegir ({delProv.length})</span>;
        return <span style={{ color: T.textFaint, fontSize: 11.5 }} title={t.proveedor_id ? "El proveedor no tiene cuentas registradas" : "La transacción no está ligada al catálogo de proveedores"}>{t.proveedor_id ? "sin cuentas" : "—"}</span>;
      },
    },
    { key: "proyecto", label: "Proyecto", render: (t) => t.proyecto || "—" },
    { key: "zona", label: "Zona", render: (t) => t.zona || "—" },''')
