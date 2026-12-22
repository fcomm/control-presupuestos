rep('const cols = ["ID proveedor SAE", "Proveedor", "Folio compra SAE", "Banco"','const cols = ["ID proveedor SAE", "Proveedor", "Folio compra SAE", "Compras", "Banco"')
rep('ws.columns = [14, 34, 22, 16, 22, 16, 14,','ws.columns = [14, 34, 22, 10, 16, 22, 16, 14,')
rep('const r = ws.addRow([g.sae, g.proveedor, g.folios.join(", "), g.banco','const r = ws.addRow([g.sae, g.proveedor, g.folios.join(", "), g.folios.length, g.banco')
rep('      [5, 6].forEach((i) => { r.getCell(i).numFmt = "@"; });','      [6, 7].forEach((i) => { r.getCell(i).numFmt = "@"; });\n      r.getCell(4).alignment = { horizontal: "center", vertical: "top" };')
