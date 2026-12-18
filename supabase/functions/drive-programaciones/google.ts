// Secretos (Supabase › Edge Functions › Secrets):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET          del client_secret / token.json
//   GOOGLE_REFRESH_TOKEN_<UNIDAD>  (p. ej. _OSB)    o GOOGLE_REFRESH_TOKEN para todas
export class Falla extends Error {}

// ---------- Google ----------
// v3.70.0: el token de acceso se guarda con su vencimiento (antes se quedaba en memoria
// mientras la función siguiera viva, aunque se hubiera cambiado el secreto).
export const tokens = new Map<string, { tk: string; vence: number; refresh: string }>();
export async function tokenDe(unidad: string) {
  const refreshAct = (Deno.env.get(`GOOGLE_REFRESH_TOKEN_${unidad}`) || Deno.env.get("GOOGLE_REFRESH_TOKEN") || "").trim();
  const c = tokens.get(unidad);
  if (c && c.vence > Date.now() + 60_000 && c.refresh === refreshAct) return c.tk;
  const limpio = (v?: string) => (v || "").trim().replace(/^["']+|["']+$/g, "");
  const id = limpio(Deno.env.get("GOOGLE_CLIENT_ID"));
  const secret = limpio(Deno.env.get("GOOGLE_CLIENT_SECRET"));
  const refresh = limpio(Deno.env.get(`GOOGLE_REFRESH_TOKEN_${unidad}`) || Deno.env.get("GOOGLE_REFRESH_TOKEN"));
  if (!id || !secret || !refresh) {
    throw new Falla(`Falta configurar la conexión a Google de ${unidad}: secretos GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y GOOGLE_REFRESH_TOKEN_${unidad} en Supabase › Edge Functions › Secrets.`);
  }
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) {
    throw new Falla(`Google rechazó la conexión de ${unidad} (${d.error || r.status}${d.error_description ? ": " + d.error_description : ""}). Revisa los secretos o vuelve a autorizar la cuenta.`);
  }
  tokens.set(unidad, { tk: d.access_token, vence: Date.now() + (Number(d.expires_in) || 3000) * 1000, refresh: refreshAct });
  return d.access_token as string;
}