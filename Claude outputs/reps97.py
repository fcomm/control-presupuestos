rep('''import { CorreoProgramacionModal, CorreosConfigPanel, puedeEnviarCorreos } from "./modulos/CorreoProgramacion";''','''import { CorreoProgramacionModal, CorreosConfigPanel, puedeEnviarCorreos } from "./modulos/CorreoProgramacion";
import { SegurosPanel } from "./modulos/SegurosVehiculos";''')
rep('''    { id: "mantenimientos", label: "Mantenimientos" },
  ];''','''    { id: "mantenimientos", label: "Mantenimientos" },
    { id: "seguros", label: "Seguros" },
  ];''')
rep('''      {sub === "mantenimientos" && (
        <MantenimientosPanel''','''      {sub === "seguros" && (
        <SegurosPanel vehiculos={vehiculos} vehiculosApi={vehiculosApi} companiasOpciones={companiasOpciones} ubicaciones={ubicaciones} />
      )}
      {sub === "mantenimientos" && (
        <MantenimientosPanel''')
