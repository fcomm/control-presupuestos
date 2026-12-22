rep('''  /* Construye el Excel sin descargarlo: la exportación''','''  /* v3.122.0: resumen para Pagos: cuánto se paga a cada cuenta de cada proveedor en el día.
     Un renglón por proveedor + cuenta (+ moneda), con los folios de compra SAE que suma. */
  const exportarResumenCuentas = async () => {
    if (!filasOrdenadas.length) { alert("No hay pagos en ese día."); return; }
    await esperarLibrerias();
    const grupos = new Map();
    for (const f of filasOrdenadas) {
      const ctaKey = String(f.clabe || f.numero_cuenta || "").replace(/\\D/g, "") || "sin-cuenta";
      const k = [f.no_sae || f.proveedor, ctaKey, monedaNorm(f.moneda)].join("¦");
      if (!grupos.has(k)) grupos.set(k, { proveedor: f.proveedor, sae: String(f.no_sae || "").replace(/^["'\\s]+|["'\\s]+$/g, ""), banco: f.banco, clabe: f.clabe, cuenta: f.numero_cuenta, swift: f.swift,
        moneda: monedaNorm(f.moneda), folios: [], monto: 0, sinCuenta: ctaKey === "sin-cuenta" });
      const g = grupos.get(k);
      const fo = String(f.folio_compra_sae || "").trim();
      if (fo && !g.folios.includes(fo)) g.folios.push(fo);
      g.monto = Math.round((g.monto + (Number(f.importe) || 0)) * 100) / 100;
    }
    const lista = [...grupos.values()].sort((a, b) => a.moneda.localeCompare(b.moneda) || String(a.proveedor).localeCompare(String(b.proveedor)) || String(a.clabe).localeCompare(String(b.clabe)));
    const wbx = new ExcelJS.Workbook();
    const ws = wbx.addWorksheet("Pagos por cuenta");
    ws.columns = [{ width: 14 }, { width: 30 }, { width: 18 }, { width: 22 }, { width: 16 }, { width: 14 }, { width: 16 }];
    const t = ws.addRow([`Pagos ${unidad} · ${fmtFecha(fechaPago)} · por proveedor y cuenta`]); t.font = { bold: true, size: 13 };
    ws.mergeCells(t.number, 1, t.number, 7);
    for (const mon of [...new Set(lista.map((g) => g.moneda))]) {
      const deMon = lista.filter((g) => g.moneda === mon);
      ws.addRow([]);
      if (new Set(lista.map((g) => g.moneda)).size > 1) { const r = ws.addRow([mon === "USD" ? "Dólares (USD)" : "Pesos (MXN)"]); r.font = { bold: true }; }
      const h = ws.addRow(["ID proveedor SAE", "Folio compra SAE", "Banco", "CLABE", "Cuenta", "SWIFT", "Monto"]);
      h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF34495E" } }; c.alignment = { vertical: "middle", wrapText: true }; });
      let prov = null;
      for (const g of deMon) {
        if (g.proveedor !== prov) {
          prov = g.proveedor;
          const p = ws.addRow([g.proveedor]); p.font = { bold: true };
          p.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFECEEF1" } }; });
          ws.mergeCells(p.number, 1, p.number, 7);
        }
        const r = ws.addRow([g.sae, g.folios.join(", "), g.banco || "", g.clabe || "", g.cuenta || "", g.swift || "", g.monto]);
        r.getCell(7).numFmt = '"$"#,##0.00';
        [4, 5].forEach((i) => { r.getCell(i).numFmt = "@"; });
        r.getCell(2).alignment = { wrapText: true, vertical: "top" };
        if (g.sinCuenta) r.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } }; });
      }
      const tot = ws.addRow(["", "", "", "", "", `Total ${mon === "USD" ? "USD" : "MXN"}`, deMon.reduce((s, g) => s + g.monto, 0)]);
      tot.font = { bold: true }; tot.getCell(7).numFmt = '"$"#,##0.00';
    }
    if (lista.some((g) => g.sinCuenta)) { ws.addRow([]); ws.addRow(["En amarillo: sin cuenta bancaria en la transacción."]).font = { italic: true, color: { argb: "FF8A6D00" } }; }
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    const buf = await wbx.xlsx.writeBuffer();
    descargarBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `Pagos por cuenta - ${unidad} - ${fechaPago}.xlsx`);
  };

  /* Construye el Excel sin descargarlo: la exportación''')
rep('''            <Button variant="ghost" onClick={exportarExcel} style={{ minWidth: 160 }}>Reporte sin Folio</Button>''','''            <Button variant="ghost" onClick={exportarExcel} style={{ minWidth: 160 }}>Reporte sin Folio</Button>
            <Button variant="ghost" onClick={exportarResumenCuentas} style={{ minWidth: 160 }} title="Cuánto se paga a cada cuenta de cada proveedor este día: folio de compra SAE, ID SAE, banco, CLABE, cuenta, SWIFT y monto">Pagos por cuenta</Button>''')
