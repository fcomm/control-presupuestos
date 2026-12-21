rep('''  if (!partidasUnidad.length) {
    return <EmptyState title="Primero crea partidas" body={`Registra al menos una partida de ${unidad} en la pestaña Partidas antes de capturar transacciones reales.`} />;
  }

  const pagTrans = usePaginacion("transacciones", transPrimerNivel,
    { agrupado: grouped, reinicio: [unidad, filtros, sort, groupBys] });
  const pagSV = usePaginacion("transacciones-sin-vincular", sinVincularFiltrado,
    { agrupado: groupedSV, reinicio: [unidad, filtrosSV, groupBysSV] });
''','''  /* v3.106.0: los hooks van antes del return anticipado; si no, al cambiar de compañía o al
     cargar los datos React truena con el error #300/#310 (distinto número de hooks). */
  const pagTrans = usePaginacion("transacciones", transPrimerNivel,
    { agrupado: grouped, reinicio: [unidad, filtros, sort, groupBys] });
  const pagSV = usePaginacion("transacciones-sin-vincular", sinVincularFiltrado,
    { agrupado: groupedSV, reinicio: [unidad, filtrosSV, groupBysSV] });

  if (!partidasUnidad.length) {
    return <EmptyState title="Primero crea partidas" body={`Registra al menos una partida de ${unidad} en la pestaña Partidas antes de capturar transacciones reales.`} />;
  }
''')
rep('''  if (!transUnidad.length) {
    return (
      <EmptyState
        title="Sin transacciones para reportar"
        body={`Todavía no hay transacciones para ${unidad}. Captúralas o impórtalas desde la pestaña Transacciones.`}
      />
    );
  }

  const hayAvisos = sinProveedorVinculado > 0 || sinCuentaVinculada > 0;

  /* Solo para la pantalla: el envío y las exportaciones siguen tomando todas. */
  const nConFaltantes = filasOrdenadas.filter((f) => f._faltan.length).length;
  const filasPantallaRP = soloFaltantes ? filasOrdenadas.filter((f) => f._faltan.length) : filasOrdenadas;
  const pagRP = usePaginacion("reporte-pagos", filasPantallaRP, { reinicio: [unidad, buscar, fechaPago, sort, soloFaltantes] });
''','''  /* Solo para la pantalla: el envío y las exportaciones siguen tomando todas.
     v3.106.0: el hook va antes del return anticipado (error #300 al quedar sin transacciones). */
  const nConFaltantes = filasOrdenadas.filter((f) => f._faltan.length).length;
  const filasPantallaRP = soloFaltantes ? filasOrdenadas.filter((f) => f._faltan.length) : filasOrdenadas;
  const pagRP = usePaginacion("reporte-pagos", filasPantallaRP, { reinicio: [unidad, buscar, fechaPago, sort, soloFaltantes] });

  if (!transUnidad.length) {
    return (
      <EmptyState
        title="Sin transacciones para reportar"
        body={`Todavía no hay transacciones para ${unidad}. Captúralas o impórtalas desde la pestaña Transacciones.`}
      />
    );
  }

  const hayAvisos = sinProveedorVinculado > 0 || sinCuentaVinculada > 0;
''')
rep('''  if (!transUnidad.length) {
    return (
      <EmptyState
        title="Sin transacciones para reportar"
        body={`Todavía no hay transacciones registradas para ${unidad}. Captúralas o impórtalas desde la pestaña Transacciones.`}
      />
    );
  }

  const pagRD = usePaginacion("reporte-pagos-direccion", filasOrdenadas, { reinicio: [unidad, buscar, fechaDesde, fechaHasta, sort] });
''','''  const pagRD = usePaginacion("reporte-pagos-direccion", filasOrdenadas, { reinicio: [unidad, buscar, fechaDesde, fechaHasta, sort] });

  if (!transUnidad.length) {
    return (
      <EmptyState
        title="Sin transacciones registradas para reportar"
        body={`Todavía no hay transacciones registradas para ${unidad}. Captúralas o impórtalas desde la pestaña Transacciones.`}
      />
    );
  }
''')
