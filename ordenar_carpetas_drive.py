#!/usr/bin/env python3
"""
ordenar_carpetas_drive.py — se corre A MANO, una vez (o cuando haga falta).

Pone en su lugar las carpetas de expediente que quedaron sueltas en el nivel
del año, de antes de que existiera el nivel por tipo:

    <COMPAÑÍA>/2026/OSB-OCT26-014            ->  <COMPAÑÍA>/2026/Transacciones/OSB-OCT26-014
    <COMPAÑÍA>/2026/OSB-264-26               ->  <COMPAÑÍA>/2026/Solicitudes/OSB-264-26
    <COMPAÑÍA>/2026/<folio de factura>       ->  <COMPAÑÍA>/2026/Facturas/<folio>

Solo MUEVE la carpeta (cambia su carpeta padre). El ID no cambia, así que los
enlaces y el drive_folder_id que guarda la app siguen funcionando, y los
archivos de adentro no se tocan.

Usa la misma configuración y el mismo token que mover_adjuntos_a_drive.py
(%USERPROFILE%\\.smi\\config.env y token.json) y sus funciones; no toca el
búfer, ni los acuses, ni manda correos.

Uso (desde la carpeta del repositorio):
    python ordenar_carpetas_drive.py                 # SIMULACIÓN: solo dice qué haría
    python ordenar_carpetas_drive.py --aplicar       # lo hace
    python ordenar_carpetas_drive.py --unidad ISE    # solo una compañía (con o sin --aplicar)

Límite a saber: el token solo puede mover carpetas que creó esta misma
aplicación (permiso drive.file). Una carpeta creada por otro medio —Zoho, o
a mano— se reporta como "sin permiso" y se deja donde está; esas se mueven a
mano en Drive.
"""

import os
import re
import sys
import argparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mover_adjuntos_a_drive as base  # noqa: E402  (reusa config, Supabase y Drive)

from googleapiclient.discovery import build  # noqa: E402
from googleapiclient.errors import HttpError  # noqa: E402

# tabla, columna de compañía, columna del folio, nombre de la carpeta de tipo
FUENTES = [
    ("transacciones",     "unidad_detectada", "folio_transaccion", base.CARPETA_TRANSACCIONES),
    ("solicitudes",       "unidad",           "folio",             base.CARPETA_SOLICITUDES),
    ("facturas_emitidas", "unidad",           "folio",             base.CARPETA_FACTURAS),
]
ES_ANIO = re.compile(r"^\d{4}$")


def filas_con_carpeta(tabla, col_unidad, col_folio, unidad):
    params = {"select": f"id,{col_unidad},{col_folio},drive_folder_id",
              "drive_folder_id": "not.is.null", "limit": "10000"}
    if unidad:
        params[col_unidad] = f"eq.{unidad}"
    try:
        return base.rest("GET", tabla, params=params) or []
    except Exception as e:  # p. ej. una tabla que no existe en esta instalación
        print(f"  (se omite {tabla}: {e})")
        return []


def main():
    ap = argparse.ArgumentParser(description="Mueve las carpetas de expediente sueltas al nivel de su tipo.")
    ap.add_argument("--aplicar", action="store_true", help="hacer los movimientos (sin esto, solo simula)")
    ap.add_argument("--unidad", help="solo esta compañía (OSB, CTM, ISE, CT)")
    args = ap.parse_args()

    cred = base.credenciales_google()
    drive = build("drive", "v3", credentials=cred, cache_discovery=False)

    meta_cache = {}

    def meta(fid):
        if fid not in meta_cache:
            # num_retries: reintenta solo cortes de red y errores 429/5xx de
            # Google (con espera creciente). Con cientos de carpetas, un corte
            # momentáneo es casi seguro.
            meta_cache[fid] = drive.files().get(
                fileId=fid, fields="id,name,parents,trashed,mimeType",
                supportsAllDrives=True).execute(num_retries=6)
        return meta_cache[fid]

    print("MODO:", "APLICAR (se mueven las carpetas)" if args.aplicar else "SIMULACIÓN (no se mueve nada)")
    tot = {"ok": 0, "mover": 0, "movidas": 0, "sin_permiso": 0, "raras": 0, "no_encontradas": 0, "fallas_red": 0}

    for tabla, col_u, col_f, tipo in FUENTES:
        filas = filas_con_carpeta(tabla, col_u, col_f, args.unidad)
        print(f"\n== {tabla}: {len(filas)} expediente(s) con carpeta")
        for f in filas:
            folio = f.get(col_f) or f["id"]
            fid = f["drive_folder_id"]
            try:
                m = meta(fid)
            except HttpError as e:
                tot["no_encontradas"] += 1
                print(f"  ? {folio}: no se encontró la carpeta en Drive ({e.resp.status})")
                continue
            except (ConnectionError, OSError) as e:
                # Si después de los reintentos la red sigue fallando, se anota y
                # se sigue: lo que falte se toma en la siguiente corrida.
                tot["fallas_red"] += 1
                print(f"  ! {folio}: falla de red ({e}). Se reintenta en la siguiente corrida.")
                continue
            if m.get("trashed"):
                tot["raras"] += 1
                print(f"  ? {folio}: la carpeta está en la papelera")
                continue
            padre_id = (m.get("parents") or [None])[0]
            if not padre_id:
                tot["raras"] += 1
                print(f"  ? {folio}: la carpeta no tiene carpeta padre visible")
                continue
            try:
                padre = meta(padre_id)
            except (ConnectionError, OSError) as e:
                tot["fallas_red"] += 1
                print(f"  ! {folio}: falla de red ({e}). Se reintenta en la siguiente corrida.")
                continue
            if padre["name"] == tipo:
                tot["ok"] += 1
                continue
            if not ES_ANIO.match(padre["name"]):
                # Ni en <año> ni en <tipo>: no se adivina, se reporta.
                tot["raras"] += 1
                print(f"  ? {folio}: está en '{padre['name']}', no en un año ni en '{tipo}'. Se deja.")
                continue

            tot["mover"] += 1
            print(f"  -> {folio}: {padre['name']}/{m['name']}  =>  {padre['name']}/{tipo}/{m['name']}")
            if not args.aplicar:
                continue
            try:
                destino = base.subcarpeta(drive, padre_id, tipo)
                drive.files().update(fileId=fid, addParents=destino, removeParents=padre_id,
                                     fields="id,parents", supportsAllDrives=True).execute(num_retries=6)
                tot["movidas"] += 1
            except HttpError as e:
                if e.resp.status in (403, 404):
                    tot["sin_permiso"] += 1
                    print(f"     sin permiso para moverla (no la creó esta aplicación). Muévela a mano.")
                else:
                    tot["fallas_red"] += 1
                    print(f"     error de Drive {e.resp.status}; se reintenta en la siguiente corrida.")
            except (ConnectionError, OSError) as e:
                tot["fallas_red"] += 1
                print(f"     falla de red ({e}); se reintenta en la siguiente corrida.")

    print("\nResumen:")
    print(f"  ya en su lugar:        {tot['ok']}")
    print(f"  por mover:             {tot['mover']}")
    if args.aplicar:
        print(f"  movidas:               {tot['movidas']}")
        print(f"  sin permiso (a mano):  {tot['sin_permiso']}")
    print(f"  casos raros (se dejan): {tot['raras']}")
    print(f"  no encontradas:        {tot['no_encontradas']}")
    if tot["fallas_red"]:
        print(f"  fallas de red:         {tot['fallas_red']}  -> vuelve a correrlo; lo ya movido sale como 'ya en su lugar'.")
    if not args.aplicar and tot["mover"]:
        print("\nEra una simulación. Para hacerlo:  python ordenar_carpetas_drive.py --aplicar")


if __name__ == "__main__":
    main()
