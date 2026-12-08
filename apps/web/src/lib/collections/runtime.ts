import { getCloudflareContext } from "@opennextjs/cloudflare";
import { RampCodec } from "../ramp/codec";
import { RampError } from "../ramp/errors";
import type { RampDatabase } from "../ramp/repository";
import { D1ChallengeStore, WalletSessions } from "../ramp/wallet-session";
import { D1CollectionRepository } from "./repository";
import { CollectionService } from "./service";

export type CollectionRuntime = { sessions: WalletSessions; service: CollectionService };
export async function createCollectionRuntime(env: Record<string,string|undefined>, database?: RampDatabase): Promise<CollectionRuntime> {
  if (!database) {
    try { const context = await getCloudflareContext({ async: true }); database = (context.env as unknown as { RAMP_DB?: RampDatabase }).RAMP_DB; } catch { /* Explicit local binding required outside Cloudflare. */ }
  }
  if (!database || !env.RAMP_ENCRYPTION_KEY || !env.NEXT_PUBLIC_CAVOS_APP_ID || !env.NEXT_PUBLIC_CAVOS_ENVIRONMENT) throw new RampError("COLLECTIONS_NOT_CONFIGURED", "Falta configurar el backend de cobros.", 503);
  const codec = new RampCodec(env.RAMP_ENCRYPTION_KEY);
  const origin = new URL(env.RAMP_WEB_ORIGIN ?? env.NEXT_PUBLIC_CAVOS_REDIRECT_URI ?? "http://localhost:3000/").origin;
  const sessions = new WalletSessions(new D1ChallengeStore(database,codec),codec,{ origin, network: "testnet", appId: env.NEXT_PUBLIC_CAVOS_APP_ID, environment: env.NEXT_PUBLIC_CAVOS_ENVIRONMENT });
  return { sessions, service: new CollectionService(new D1CollectionRepository(database,codec),codec) };
}
