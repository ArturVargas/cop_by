import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { RampDatabase } from "../ramp/repository";
import { RampError } from "../ramp/errors";

export type WalletFeatures = {
  receive: boolean;
  send: boolean;
  currencies: ("BRL" | "COP" | "MXN")[];
};
export type ClientView = WalletFeatures & { name: string; origin: string; email: string };
export type Membership = {
  id: string;
  view: ClientView;
  address: string | null;
  bind: (address: string) => Promise<void>;
};

type Client = {
  id: string; name: string; access_aud: string;
  can_send: number; can_receive: number; spei: number; breb: number; pix: number;
};
type Dependencies = { db?: RampDatabase; keys?: JWTVerifyGetKey; issuer?: string };

function deny(): never {
  throw new RampError("PRIVATE_WALLET", "Esta cuenta es privada. Usa tu correo autorizado.", 403);
}

let jwks: { issuer: string; keys: JWTVerifyGetKey } | undefined;
function signingKeys(issuer: string) {
  if (jwks?.issuer !== issuer) {
    jwks = { issuer, keys: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)) };
  }
  return jwks.keys;
}

export async function authorizeClient(host: string, headers: Pick<Headers,"get">, deps: Dependencies = {}): Promise<Membership | null> {
  host = host.toLowerCase();
  if (host === "stellar.copby.money" || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return null;
  const token = headers.get("cf-access-jwt-assertion");
  const issuer = deps.issuer ?? process.env.WHITE_LABEL_ACCESS_ISSUER;
  if (!/^[a-z0-9-]{1,63}\.copby\.money$/.test(host) || !token || !issuer ||
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) deny();
  try {
    const db = deps.db ?? ((await getCloudflareContext({async:true})).env as unknown as {RAMP_DB: RampDatabase}).RAMP_DB;
    const client = await db.prepare("SELECT * FROM wallet_clients WHERE host=?1 AND enabled=1").bind(host).first<Client>();
    if (!client || !/^[a-z0-9-]{1,32}$/.test(client.id) || !client.access_aud || !client.name.trim()) deny();
    const { payload } = await jwtVerify(token, deps.keys ?? signingKeys(issuer), {
      algorithms: ["RS256"], issuer, audience: client.access_aud, requiredClaims: ["exp", "email"],
    });
    if (typeof payload.email !== "string" || !/^[^@\s]+@[^@\s]+$/.test(payload.email)) deny();
    const email = payload.email.toLowerCase();
    const member = await db.prepare("SELECT address FROM wallet_members WHERE client_id=?1 AND email=?2 AND enabled=1")
      .bind(client.id,email).first<{address:string|null}>();
    if (!member) deny();
    const currencies: WalletFeatures["currencies"] = [];
    if (client.pix === 1) currencies.push("BRL");
    if (client.breb === 1) currencies.push("COP");
    if (client.spei === 1) currencies.push("MXN");
    return {
      id: client.id, address: member.address,
      view: { name: client.name, origin: "https://" + host, email, currencies,
        send: client.can_send === 1, receive: client.can_receive === 1 },
      // Only call after the existing Stellar proof has been verified.
      async bind(address) {
        const bound = await db.prepare(`UPDATE wallet_members SET address=?3
          WHERE client_id=?1 AND email=?2 AND enabled=1 AND (address IS NULL OR address=?3)
          RETURNING address`).bind(client.id,email,address).first().catch(() => null);
        if (!bound) deny();
      },
    };
  } catch { return deny(); }
}
