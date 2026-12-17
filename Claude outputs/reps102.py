rep('''  responsables: [], gps: "", notas: "", seguro_renovar_anio: "",
};''','''  responsables: [], gps: "", notas: "", seguro_renovar_anio: "",
  placas_estado: "", combustible: "", adaptaciones: "", tipo_carga: "", uso: "", actividad: "",
};''')
rep('''        notas: txtVeh(f.notas) || null,
      });
      onClose();''','''        notas: txtVeh(f.notas) || null,
        placas_estado: txtVeh(f.placas_estado) || null,
        combustible: txtVeh(f.combustible) || null,
        adaptaciones: txtVeh(f.adaptaciones) || null,
        tipo_carga: txtVeh(f.tipo_carga) || null,
        uso: txtVeh(f.uso) || null,
        actividad: txtVeh(f.actividad) || null,
      });
      onClose();''')
rep('''        <Field label="VIN">
          <TextInput value={f.vin} onChange={(e) => set("vin", e.target.value)} />''','''        <Field label="Estado de placas">
          <TextInput value={f.placas_estado} onChange={(e) => set("placas_estado", e.target.value)} placeholder="VER" />
        </Field>
        <Field label="VIN">
          <TextInput value={f.vin} onChange={(e) => set("vin", e.target.value)} />''')
rep('''            {VEH_GPS.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
        </Field>
      </div>
''','''            {VEH_GPS.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
        </Field>
        <Field label="Combustible">
          <Select value={f.combustible || ""} onChange={(e) => set("combustible", e.target.value)}>
            <option value="">— Sin dato —</option>
            {["Gasolina", "Diesel", "Gas", "Eléctrico", "Híbrido"].concat(f.combustible && !["Gasolina", "Diesel", "Gas", "Eléctrico", "Híbrido"].includes(f.combustible) ? [f.combustible] : [])
              .map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Tipo de carga">
          <TextInput value={f.tipo_carga} onChange={(e) => set("tipo_carga", e.target.value)} placeholder="Normal / Materiales peligrosos" />
        </Field>
        <Field label="Uso">
          <TextInput value={f.uso} onChange={(e) => set("uso", e.target.value)} placeholder="Carga comercial" />
        </Field>
      </div>

      <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <Field label="Adaptaciones">
          <TextInput value={f.adaptaciones} onChange={(e) => set("adaptaciones", e.target.value)} placeholder="Plataforma con barandales" />
        </Field>
        <Field label="Actividad">
          <TextInput value={f.actividad} onChange={(e) => set("actividad", e.target.value)} placeholder="Movimientos diversos" />
        </Field>
      </div>
''')
rep('''  { key: "placas", label: "Placas" },
  { key: "vin", label: "VIN" },
  { key: "no_motor", label: "No. Motor" },
  { key: "gps", label: "GPS" },
  { key: "responsables", label: "Responsables" },
  { key: "smi", label: "SMI abiertas" },''','''  { key: "placas", label: "Placas" },
  { key: "placas_estado", label: "Edo. Placas" },
  { key: "vin", label: "VIN" },
  { key: "no_motor", label: "No. Motor" },
  { key: "combustible", label: "Combustible" },
  { key: "adaptaciones", label: "Adaptaciones" },
  { key: "tipo_carga", label: "Tipo de carga" },
  { key: "uso", label: "Uso" },
  { key: "actividad", label: "Actividad" },
  { key: "gps", label: "GPS" },
  { key: "responsables", label: "Responsables" },
  { key: "smi", label: "SMI abiertas" },''')
rep('''  { value: "anio", label: "Año" },
  { value: "_proyectos", label: "Proyectos" },
];''','''  { value: "anio", label: "Año" },
  { value: "_proyectos", label: "Proyectos" },
  { value: "combustible", label: "Combustible" },
  { value: "tipo_carga", label: "Tipo de carga" },
  { value: "uso", label: "Uso" },
  { value: "actividad", label: "Actividad" },
];''')
