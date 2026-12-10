"""
Autoriza la cuenta de Google de una compañía (ISE, CTM, CT…) para que la app
pueda usar su Drive (Programaciones de Pago) y, si se habilita, enviar correo.

Uso (en tu computadora, desde la carpeta del repositorio):
    python autorizar_cuenta_google.py CTM
    python autorizar_cuenta_google.py ISE

Qué hace:
  1. Abre el navegador para que entres con la cuenta de esa compañía
     (p. ej. francisco.munoz@ctxmx.com) y aceptes los permisos.
  2. Guarda la autorización en  <carpeta de configuración>/token_<CIA>.json
     (la misma carpeta .smi donde vive credenciales.json; fuera del repo).
  3. Te dice qué valor copiar a Supabase › Edge Functions › Secrets como
     GOOGLE_REFRESH_TOKEN_<CIA>.  El valor NO se imprime en pantalla: se
     copia al portapapeles (Windows) para que lo pegues directo.

Usa el mismo client_secret (credenciales.json) que mover_adjuntos_a_drive.py,
así GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Supabase sirven para todas.
"""
import os
import sys
import json
import subprocess

from google_auth_oauthlib.flow import InstalledAppFlow

CARPETA_CONF = os.environ.get("SMI_CONF_DIR") or os.path.join(os.path.expanduser("~"), ".smi")
CREDENCIALES = os.environ.get("GOOGLE_CREDENCIALES") or os.path.join(CARPETA_CONF, "credenciales.json")

# Los mismos permisos que la cuenta de OSB:
#   drive.file               crear carpetas y subir archivos (solo lo que crea la app)
#   drive.metadata.readonly  ver nombres y estructura de Drive (sin abrir archivos)
#   gmail.send               enviar correo (solo enviar; no lee ni borra)
SCOPES = [
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/drive.metadata.readonly",
    "https://www.googleapis.com/auth/drive.readonly",  # v3.67: leer PDFs de Aspel que suben otros (Crear transacción desde carpeta)
    "https://www.googleapis.com/auth/gmail.send",
]

CUENTAS = {
    "CTM": "francisco.munoz@ctxmx.com",
    "ISE": "francisco.munoz@integron.com.mx",
    "CT": "compras@ctech9.com",
    "OSB": "francisco.munoz@osbog.com",
}


def main():
    if len(sys.argv) < 2 or sys.argv[1].upper() not in CUENTAS:
        sys.exit(f"Indica la compañía: python {os.path.basename(__file__)} {'|'.join(CUENTAS)}")
    cia = sys.argv[1].upper()
    cuenta = CUENTAS[cia]
    if not os.path.exists(CREDENCIALES):
        sys.exit(f"No encuentro {CREDENCIALES} (el client_secret de la app de escritorio).")

    print(f"\nAutorizando {cia} con la cuenta {cuenta}.")
    print("Se abrirá el navegador: entra con ESA cuenta y acepta los permisos.")
    print("Si aparece 'Google no verificó esta app': Configuración avanzada → Ir a … (no seguro).\n")

    flow = InstalledAppFlow.from_client_secrets_file(CREDENCIALES, SCOPES)
    # access_type=offline + prompt=consent: así Google siempre entrega el
    # refresh_token, aunque la cuenta ya hubiera autorizado antes.
    cred = flow.run_local_server(port=0, access_type="offline", prompt="consent", login_hint=cuenta)
    if not cred.refresh_token:
        sys.exit("Google no entregó refresh_token. Vuelve a correr el script.")

    destino = os.path.join(CARPETA_CONF, f"token_{cia}.json")
    with open(destino, "w", encoding="utf8") as fh:
        fh.write(cred.to_json())

    copiado = False
    try:
        subprocess.run("clip", input=cred.refresh_token.encode("ascii"), check=True, shell=True)
        copiado = True
    except Exception:
        pass

    print(f"\nListo. Autorización guardada en: {destino}")
    print(f"\nAhora en Supabase › Edge Functions › Secrets agrega:")
    print(f"    Name:  GOOGLE_REFRESH_TOKEN_{cia}")
    if copiado:
        print("    Value: (ya está en tu portapapeles: solo pega con Ctrl+V)")
    else:
        print(f"    Value: el campo \"refresh_token\" de {destino}")
    print("\nNo compartas ese valor por chat ni correo.\n")


if __name__ == "__main__":
    main()
