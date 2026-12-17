import re as _re
global body
n0 = body.index("function VehiculoModal(")
n1 = body.index("const guardar = async", n0)
n2 = body.index("onClose();", n1)
seg = body[n1:n2]
seg2 = seg
for k in ["no_economico", "placas", "vin", "no_motor", "fabricante", "subtipo", "modelo", "notas"]:
    seg2 = seg2.replace(f"f.{k}.trim()", f"txtVeh(f.{k})")
seg2 = seg2.replace('''        seguro_renovar_anio: f.seguro_renovar_anio ? Number(f.seguro_renovar_anio) : null,
''', "")
assert seg2 != seg and "seguro_renovar_anio" not in seg2
body = body[:n1] + seg2 + body[n2:]
rep('''function VehiculoModal({''','''/* v3.98.0: un campo vacío llega de la base como null; .trim() sobre null tumbaba el guardado. */
const txtVeh = (s) => String(s ?? "").trim();

function VehiculoModal({''')
rep('''        <Field label="Seguro">
          <Select value={f.seguro_renovar_anio} onChange={(e) => set("seguro_renovar_anio", e.target.value)}>
            <option value="">— Sin renovación —</option>
            {[...new Set([new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() + 2,
              ...(f.seguro_renovar_anio ? [Number(f.seguro_renovar_anio)] : [])])].sort().map((a) => (
              <option key={a} value={String(a)}>Renovar seguro {a}</option>
            ))}
          </Select>
        </Field>
''','')
rep('''  { key: "seguro", label: "Seguro" },
''','')
rep('''        <MultiSelect opciones={seguroOpciones} seleccionados={[...seguro]} onChange={(v) => setSeguro(new Set(v))} todosLabel="Todo seguro" unidadLabel=" opciones" />
''','')
rep('''      admin: [...admin], tipos: [...tipos], proyectos: [...proyectos], seguro: [...seguro],''','''      admin: [...admin], tipos: [...tipos], proyectos: [...proyectos],''')
